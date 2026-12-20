import { readFileSync } from 'node:fs';
import { z } from 'zod';
import {
  createAppointmentSchema,
  listAppointmentsQuerySchema,
  updateAppointmentSchema,
  updateStatusSchema,
} from '../modules/appointments/appointments.schemas.ts';
import { loginSchema, registerSchema } from '../modules/auth/auth.schemas.ts';
import { createPatientSchema, updatePatientSchema } from '../modules/patients/patients.schemas.ts';
import {
  createProcedureSchema,
  updateProcedureSchema,
} from '../modules/procedures/procedures.schemas.ts';

type JsonSchema = Record<string, unknown>;

/**
 * Converte um schema Zod em JSON Schema (draft 2020-12, o mesmo dialeto do OpenAPI 3.1).
 * `io: 'input'` descreve o que o cliente envia (antes de transforms e defaults).
 */
function toSchema(schema: z.ZodType, io: 'input' | 'output' = 'input'): JsonSchema {
  const json: JsonSchema = z.toJSONSchema(schema, {
    io,
    // `z.email()`/`z.iso.*` exportam a regex interna em `pattern` além do `format`; o Swagger UI
    // gera exemplos a partir dela (e-mails ilegíveis, ano 5200). O `format` já descreve o campo.
    override: ({ jsonSchema }) => {
      if (jsonSchema.format && jsonSchema.pattern) delete jsonSchema.pattern;
      // `z.int()` limita a ±Number.MAX_SAFE_INTEGER por conta própria; o Swagger UI usaria o
      // mínimo como exemplo (preço -9007199254740991). Limites reais ficam no schema.
      if (jsonSchema.minimum === Number.MIN_SAFE_INTEGER) delete jsonSchema.minimum;
      if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER) delete jsonSchema.maximum;
    },
  });
  // O dialeto já é o padrão do OpenAPI 3.1; `$schema` em cada pedaço só polui a doc.
  delete json.$schema;
  return json;
}

// --- Exemplos ---
// Sem eles o Swagger UI inventa valores a partir de `pattern`/limites/`format` (telefone
// "919046+(", consulta agendada para agora, `page` com 40 dígitos). Data futura fixa: o
// exemplo de agendamento precisa passar na validação "no futuro".

const EXAMPLE = {
  userName: 'Ana Souza',
  // Único por boot do servidor: na demo compartilhada um e-mail fixo dá 409 depois do primeiro
  // register. O mesmo valor aparece no register e no login, então o fluxo funciona sem editar.
  email: `ana-${Date.now().toString(36)}@example.com`,
  password: 'senha-segura',
  patientName: 'João da Silva',
  phone: '(11) 98765-4321',
  birthDate: '1985-04-12',
  procedureName: 'Consulta de rotina',
  priceCents: 15000,
  scheduledAt: '2030-03-15T14:30:00-03:00',
  notes: 'Retorno: trazer exames.',
  createdAt: '2026-01-10T12:00:00.000Z',
} as const;

/**
 * Põe `examples` (OpenAPI 3.1 / JSON Schema) nas propriedades de primeiro nível. Campo
 * inexistente quebra no boot: um exemplo não fica para trás quando o schema muda.
 */
function withExamples(schema: JsonSchema, examples: Record<string, unknown>): JsonSchema {
  const properties = (schema.properties ?? {}) as Record<string, JsonSchema>;
  for (const [key, value] of Object.entries(examples)) {
    const property = properties[key];
    if (!property) throw new Error(`Exemplo para campo inexistente no schema: ${key}`);
    property.examples = [value];
  }
  return schema;
}

// --- Respostas: só documentação; a fonte da verdade são os services. ---

const example = (value: unknown) => ({ examples: [value] });

const timestamp = z.iso.datetime().meta(example(EXAMPLE.createdAt));
const id = z.int().positive();

const user = z.object({
  id,
  name: z.string().meta(example(EXAMPLE.userName)),
  email: z.email().meta(example(EXAMPLE.email)),
  createdAt: timestamp,
});

const patient = z.object({
  id,
  name: z.string().meta(example(EXAMPLE.patientName)),
  phone: z.string().nullable().meta(example(EXAMPLE.phone)),
  birthDate: z.iso.date().nullable().meta(example(EXAMPLE.birthDate)),
  createdAt: timestamp,
});

const procedure = z.object({
  id,
  name: z.string().meta(example(EXAMPLE.procedureName)),
  priceCents: z.int().min(0).meta(example(EXAMPLE.priceCents)),
  createdAt: timestamp,
});

const appointment = z.object({
  id,
  // Resposta sempre em UTC (o mesmo instante do exemplo de entrada).
  scheduledAt: z.iso.datetime().meta(example('2030-03-15T17:30:00.000Z')),
  status: z.enum(['scheduled', 'completed', 'canceled']),
  notes: z.string().nullable().meta(example(EXAMPLE.notes)),
  createdAt: timestamp,
  patient: patient.omit({ createdAt: true }),
  procedures: z.array(procedure.omit({ createdAt: true })),
  totalCents: z
    .int()
    .min(0)
    .describe('Soma de `priceCents` dos procedimentos.')
    .meta(example(EXAMPLE.priceCents)),
});

const error = z.object({
  error: z.object({
    code: z.string().meta(example('VALIDATION_ERROR')),
    message: z.string().meta(example('Dados inválidos.')),
    details: z
      .array(
        z.object({
          path: z.string().meta(example('body.email')),
          message: z.string().meta(example('Invalid email address')),
        }),
      )
      .optional(),
  }),
});

const components = {
  securitySchemes: {
    bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
  },
  schemas: {
    User: toSchema(user, 'output'),
    Patient: toSchema(patient, 'output'),
    Procedure: toSchema(procedure, 'output'),
    Appointment: toSchema(appointment, 'output'),
    Error: toSchema(error, 'output'),
  },
};

// --- Helpers de operação ---

const ref = (name: keyof typeof components.schemas) => ({ $ref: `#/components/schemas/${name}` });

const json = (schema: JsonSchema) => ({ content: { 'application/json': { schema } } });

/** `{ chave: Schema }` — envelope das respostas (`{ patient }`, `{ user }`...). */
const wrapped = (key: string, schema: JsonSchema) => ({
  type: 'object',
  properties: { [key]: schema },
  required: [key],
});

const ERROR_DESCRIPTIONS = {
  400: 'Dados inválidos.',
  401: 'Não autenticado.',
  404: 'Recurso não encontrado (ou de outro usuário).',
  409: 'Conflito com o estado atual.',
  429: 'Muitas tentativas.',
} as const;

type ErrorStatus = keyof typeof ERROR_DESCRIPTIONS;

type OperationSpec = {
  summary: string;
  description?: string;
  tag: string;
  auth?: boolean;
  body?: z.ZodType;
  query?: z.ZodType;
  pathId?: boolean;
  /** Exemplo de cada campo do `body` ou da `query`. */
  examples?: Record<string, unknown>;
  success: { status: number; description: string; schema?: JsonSchema };
  errors?: ErrorStatus[];
};

const idParameter = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'integer', minimum: 1 },
};

/** Cada propriedade do schema de query vira um parâmetro `in: query`. */
function queryParameters(schema: z.ZodType, examples: Record<string, unknown> = {}) {
  const { properties = {}, required = [] } = withExamples(toSchema(schema), examples) as {
    properties?: Record<string, JsonSchema>;
    required?: string[];
  };
  // O Swagger UI ignora `examples` do schema em parâmetros, e `example` no parâmetro preencheria
  // o campo (e seria enviado no "Try it out"). O exemplo vai na descrição: visível, não enviado.
  return Object.entries(properties).map(([name, propertySchema]) => ({
    name,
    in: 'query',
    required: required.includes(name),
    ...(name in examples && { description: `Ex.: \`${String(examples[name])}\`` }),
    schema: propertySchema,
  }));
}

function operation(spec: OperationSpec) {
  const { auth = true, success } = spec;
  const errors = new Set<ErrorStatus>(spec.errors);
  if (spec.body || spec.query || spec.pathId) errors.add(400);
  if (auth) errors.add(401);
  if (spec.pathId) errors.add(404);

  const parameters = [
    ...(spec.pathId ? [idParameter] : []),
    ...(spec.query ? queryParameters(spec.query, spec.examples) : []),
  ];

  return {
    summary: spec.summary,
    ...(spec.description && { description: spec.description }),
    tags: [spec.tag],
    ...(auth && { security: [{ bearerAuth: [] }] }),
    ...(parameters.length > 0 && { parameters }),
    ...(spec.body && {
      requestBody: {
        required: true,
        ...json(withExamples(toSchema(spec.body), spec.examples ?? {})),
      },
    }),
    responses: {
      [success.status]: {
        description: success.description,
        ...(success.schema && json(success.schema)),
      },
      ...Object.fromEntries(
        [...errors]
          .sort()
          .map((status) => [
            status,
            { description: ERROR_DESCRIPTIONS[status], ...json(ref('Error')) },
          ]),
      ),
    },
  };
}

/** CRUD padrão de um recurso do usuário (patients, procedures). */
function crud(options: {
  tag: string;
  /** Segmento da rota e chave do envelope (`patient` → `{ patient }`). */
  singular: string;
  plural: string;
  /** Nome no resumo da operação (`paciente`). */
  label: { singular: string; plural: string };
  schema: 'Patient' | 'Procedure';
  create: z.ZodType;
  update: z.ZodType;
  /** Exemplos dos campos do body (create e update têm os mesmos campos). */
  examples: Record<string, unknown>;
  deleteErrors?: ErrorStatus[];
}) {
  const { tag, singular, plural, schema, examples, label } = options;
  const one = wrapped(singular, ref(schema));
  return {
    [`/${plural}`]: {
      post: operation({
        tag,
        summary: `Cria ${label.singular}`,
        body: options.create,
        examples,
        success: { status: 201, description: 'Criado.', schema: one },
      }),
      get: operation({
        tag,
        summary: `Lista ${label.plural}`,
        success: {
          status: 200,
          description: 'Lista do usuário.',
          schema: wrapped(plural, { type: 'array', items: ref(schema) }),
        },
      }),
    },
    [`/${plural}/{id}`]: {
      get: operation({
        tag,
        summary: `Detalha ${label.singular}`,
        pathId: true,
        success: { status: 200, description: 'Encontrado.', schema: one },
      }),
      patch: operation({
        tag,
        summary: `Edita ${label.singular} (parcial)`,
        pathId: true,
        body: options.update,
        examples,
        success: { status: 200, description: 'Atualizado.', schema: one },
      }),
      delete: operation({
        tag,
        summary: `Remove ${label.singular}`,
        pathId: true,
        success: { status: 204, description: 'Removido.' },
        errors: options.deleteErrors,
      }),
    },
  };
}

const { version } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };

const oneAppointment = wrapped('appointment', ref('Appointment'));

const appointmentExamples = {
  patientId: 1,
  scheduledAt: EXAMPLE.scheduledAt,
  notes: EXAMPLE.notes,
  procedureIds: [1],
};

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'Medical Appointments API',
    version,
    description:
      'API para um profissional de saúde gerenciar pacientes, procedimentos e a própria agenda. ' +
      'Faça login em `POST /auth/login` e use o token em **Authorize**.',
  },
  components,
  paths: {
    '/health': {
      get: operation({
        tag: 'Infra',
        summary: 'Healthcheck',
        auth: false,
        success: {
          status: 200,
          description: 'API no ar.',
          schema: { type: 'object', properties: { status: { const: 'ok' } } },
        },
      }),
    },
    '/auth/register': {
      post: operation({
        tag: 'Auth',
        summary: 'Cria conta',
        description:
          'O e-mail precisa ser único: se outra pessoa já usou o do exemplo, troque por outro ' +
          '(e-mail repetido responde **409**). Depois, faça login com o mesmo e-mail e senha.',
        auth: false,
        body: registerSchema,
        examples: { name: EXAMPLE.userName, email: EXAMPLE.email, password: EXAMPLE.password },
        success: {
          status: 201,
          description: 'Conta criada.',
          schema: wrapped('user', ref('User')),
        },
        errors: [409],
      }),
    },
    '/auth/login': {
      post: operation({
        tag: 'Auth',
        summary: 'Login (limite de tentativas falhas por IP)',
        auth: false,
        body: loginSchema,
        examples: { email: EXAMPLE.email, password: EXAMPLE.password },
        success: {
          status: 200,
          description: 'Token JWT.',
          schema: {
            type: 'object',
            properties: {
              token: {
                type: 'string',
                examples: ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.assinatura'],
              },
              user: ref('User'),
            },
            required: ['token', 'user'],
          },
        },
        errors: [429],
      }),
    },
    '/users/me': {
      get: operation({
        tag: 'Auth',
        summary: 'Usuário autenticado',
        success: { status: 200, description: 'Usuário.', schema: wrapped('user', ref('User')) },
      }),
    },
    ...crud({
      tag: 'Patients',
      singular: 'patient',
      plural: 'patients',
      label: { singular: 'paciente', plural: 'pacientes' },
      schema: 'Patient',
      create: createPatientSchema,
      update: updatePatientSchema,
      examples: { name: EXAMPLE.patientName, phone: EXAMPLE.phone, birthDate: EXAMPLE.birthDate },
      deleteErrors: [409],
    }),
    ...crud({
      tag: 'Procedures',
      singular: 'procedure',
      plural: 'procedures',
      label: { singular: 'procedimento', plural: 'procedimentos' },
      schema: 'Procedure',
      create: createProcedureSchema,
      update: updateProcedureSchema,
      examples: { name: EXAMPLE.procedureName, priceCents: EXAMPLE.priceCents },
    }),
    '/appointments': {
      post: operation({
        tag: 'Appointments',
        summary: 'Agenda consulta',
        body: createAppointmentSchema,
        examples: appointmentExamples,
        success: { status: 201, description: 'Agendada.', schema: oneAppointment },
        errors: [404, 409],
      }),
      get: operation({
        tag: 'Appointments',
        summary: 'Lista consultas (filtros e paginação)',
        query: listAppointmentsQuerySchema,
        examples: {
          from: '2030-03-01T00:00:00-03:00',
          to: '2030-04-01T00:00:00-03:00',
          status: 'scheduled',
          patientId: '1',
          page: '1',
          limit: '20',
        },
        success: {
          status: 200,
          description: 'Página de consultas, ordenadas por `scheduledAt`.',
          schema: {
            type: 'object',
            properties: {
              appointments: { type: 'array', items: ref('Appointment') },
              page: { type: 'integer', minimum: 1, examples: [1] },
              limit: { type: 'integer', minimum: 1, maximum: 100, examples: [20] },
              total: {
                type: 'integer',
                minimum: 0,
                examples: [1],
                description: 'Total com os filtros (todas as páginas).',
              },
            },
            required: ['appointments', 'page', 'limit', 'total'],
          },
        },
      }),
    },
    '/appointments/{id}': {
      get: operation({
        tag: 'Appointments',
        summary: 'Detalha consulta',
        pathId: true,
        success: { status: 200, description: 'Encontrada.', schema: oneAppointment },
      }),
      patch: operation({
        tag: 'Appointments',
        summary: 'Edita consulta agendada (parcial)',
        pathId: true,
        body: updateAppointmentSchema,
        examples: appointmentExamples,
        success: { status: 200, description: 'Atualizada.', schema: oneAppointment },
        errors: [409],
      }),
      delete: operation({
        tag: 'Appointments',
        summary: 'Remove consulta',
        pathId: true,
        success: { status: 204, description: 'Removida.' },
      }),
    },
    '/appointments/{id}/status': {
      patch: operation({
        tag: 'Appointments',
        summary: 'Conclui ou cancela consulta',
        pathId: true,
        body: updateStatusSchema,
        examples: { status: 'completed' },
        success: { status: 200, description: 'Status alterado.', schema: oneAppointment },
        errors: [409],
      }),
    },
  },
};
