const ref = name => ({ $ref: '#/components/schemas/' + name });
const json = schema => ({ 'application/json': { schema } });
const string = { type: 'string' };
const nullableText = maxLength => ({ type: 'string', nullable: true, maxLength });
const fields = {
  title: { type: 'string', minLength: 1, maxLength: 120 },
  description: nullableText(5000), category: nullableText(60), venue: nullableText(200),
  startsAt: { type: 'string', format: 'date-time', nullable: true },
  endsAt: { type: 'string', format: 'date-time', nullable: true },
  capacity: { type: 'integer', minimum: 1, maximum: 100000, nullable: true }
};
const items = schema => ({ type: 'object', properties: { items: { type: 'array', items: schema } } });
const param = (name, location, schema, required = false, description = '') => ({ name, in: location, required, schema, description });
const eventId = param('id', 'path', string, true, 'Event ID');
const userId = param('userId', 'path', string, true, 'Participant ID');
const paging = [
  param('limit', 'query', { type: 'integer', minimum: 1, maximum: 100, default: 20 }),
  param('offset', 'query', { type: 'integer', minimum: 0, maximum: 1000000, default: 0 }),
  param('q', 'query', string), param('category', 'query', string)
];
function operation(summary, { auth = true, optional = false, parameters = [], body, response, status = 200, tag = 'Events' } = {}) {
  const success = { description: status === 204 ? 'No content' : 'Success' };
  if (response) success.content = json(response);
  const op = {
    summary, tags: [tag],
    security: auth ? [{ DemoIdentity: [] }] : optional ? [{}, { DemoIdentity: [] }] : [],
    parameters,
    responses: {
      [status]: success,
      ...Object.fromEntries([400,401,403,404,409,413,415,500].map(code => [code, {
        description: ({400:'Invalid input',401:'Identity required',403:'Forbidden',404:'Not found',409:'State conflict',413:'Body too large',415:'Unsupported content type',500:'Unexpected error'})[code],
        content: json(ref('Error'))
      }]))
    }
  };
  if (body) op.requestBody = { required: true, content: json(body) };
  return op;
}
const event = ref('Event');
const eventList = ref('EventPage');
export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'CampusFlow API', version: '1.0.0',
    description: 'Campus event discovery and management. X-User-Id is a local demo identity selector, not production authentication.'
  },
  servers: [{ url: '/', description: 'Current API server' }],
  components: {
    securitySchemes: { DemoIdentity: { type: 'apiKey', in: 'header', name: 'X-User-Id', description: 'Seeded demo user ID. Never use as production authentication.' } },
    schemas: {
      EventFields: { type: 'object', additionalProperties: false, properties: fields },
      NewEvent: { allOf: [ref('EventFields'), { type: 'object', required: ['title'] }] },
      Event: { type: 'object', properties: {
        ...fields, id: string, ownerId: string, organizerName: string,
        status: { type: 'string', enum: ['draft','published','cancelled'] },
        confirmedCount: { type: 'integer' }, createdAt: { type: 'string', format: 'date-time' },
        updatedAt: { type: 'string', format: 'date-time' }, saved: { type: 'boolean' },
        registrationStatus: { type: 'string', nullable: true, enum: ['confirmed','cancelled',null] }
      } },
      EventPage: { type: 'object', properties: { items: { type: 'array', items: event }, page: {
        type: 'object', properties: { limit: { type:'integer' }, offset: { type:'integer' }, total: { type:'integer' } }
      } } },
      User: { type: 'object', properties: { id: string, name: string, role: { type: 'string', enum: ['student','organizer'] } } },
      Participant: { type: 'object', properties: {
        id: string, name: string, status: { type: 'string', enum: ['confirmed','cancelled'] },
        createdAt: { type: 'string', format: 'date-time' }, updatedAt: { type: 'string', format: 'date-time' }
      } },
      Registration: { type: 'object', properties: {
        status: { type: 'string', enum: ['confirmed','cancelled'] }, event,
        createdAt: { type: 'string', format: 'date-time' }, updatedAt: { type: 'string', format: 'date-time' }
      } },
      Error: { type: 'object', properties: { error: { type: 'object', properties: {
        code: string, message: string, details: { type: 'object', additionalProperties: true }
      } } } }
    }
  },
  paths: {
    '/health': { get: operation('Check API and database', { auth: false, tag: 'System', response: { type:'object', properties: { status: string, database: { type:'boolean' } } } }) },
    '/openapi.json': { get: operation('Get this API specification', { auth: false, tag: 'System', response: { type:'object' } }) },
    '/me': { get: operation('Get current demo user', { tag: 'Users', response: ref('User') }) },
    '/events': {
      get: operation('Discover upcoming published events', { auth: false, optional: true, parameters: paging, response: eventList }),
      post: operation('Create a draft', { body: ref('NewEvent'), response: event, status: 201 })
    },
    '/events/{id}': {
      get: operation('Get an event, including an owned draft', { auth: false, optional: true, parameters: [eventId], response: event }),
      patch: operation('Update an owned event', { parameters: [eventId], body: ref('EventFields'), response: event }),
      delete: operation('Delete an owned draft', { parameters: [eventId], status: 204 })
    },
    '/events/{id}/publish': { post: operation('Publish a complete future draft', { parameters: [eventId], response: event }) },
    '/events/{id}/cancel': { post: operation('Cancel a published event and its registrations', { parameters: [eventId], response: event }) },
    '/events/{id}/save': {
      put: operation('Save an upcoming event', { parameters: [eventId], response: event, tag: 'Student actions' }),
      delete: operation('Remove a saved event', { parameters: [eventId], status: 204, tag: 'Student actions' })
    },
    '/events/{id}/registrations': { post: operation('Register for an upcoming event', { parameters: [eventId], response: event, status: 201, tag: 'Student actions' }) },
    '/events/{id}/registrations/me': { delete: operation('Cancel your registration', { parameters: [eventId], status: 204, tag: 'Student actions' }) },
    '/events/{id}/participants': { get: operation('List participants for an owned event', { parameters: [eventId], response: items(ref('Participant')), tag: 'Organizer actions' }) },
    '/events/{id}/participants/{userId}': { delete: operation('Cancel a participant registration', { parameters: [eventId, userId], status: 204, tag: 'Organizer actions' }) },
    '/me/events': { get: operation('List your organized events', { parameters: [...paging, param('status','query',{type:'string',enum:['draft','published','cancelled']})], response: eventList, tag: 'Organizer actions' }) },
    '/me/saved': { get: operation('List saved events', { response: items(event), tag: 'Student actions' }) },
    '/me/registrations': { get: operation('List your registration history', { response: items(ref('Registration')), tag: 'Student actions' }) }
  }
};
