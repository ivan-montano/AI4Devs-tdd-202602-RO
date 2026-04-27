
## PROMPT 1

Rol: Eres un **Test Architect Senior** diseñando testing para aplicaciones con stack @.cursor/rules/stack-tecnologico.mdc 

Objetivo: Analiza el repo y la documentación del proyecto, y extrae y devuélveme un resumen estructurado con:
    - Configuración necesaria para crear una suite de tests unitarios en Jest para la funcionalidad de insertar candidatos (addCandidate) en base de datos. 
    - Indicame si hace falta algun detalle






## PROMPT 2

Rol: Eres un **Test Architect Senior** diseñando testing para aplicaciones con stack @.cursor/rules/stack-tecnologico.mdc 

Objetivo:
- crea una suite de tests unitarios en Jest para la funcionalidad de insertar candidatos en base de datos.

Requisitos:
- tener en cuenta 2 familias principales de tests: recepción de los datos del formulario frontend, y guardado en la base de datos.
- se requiere al menos 1 tests que cubran cada familia
- si alguno de los tests requiere interacción con base de datos, puedes proponer mockearla para no alterar los datos con `mock prisms client`. 
  Puedes encontrar información aca: (https://www.prisma.io/blog/testing-series-1-8eRB5p0Y8o#mock-prisma-client), puedes proponer la configuracion necesaria.
- Utiliza buenas prácticas de testing en la medida de lo posible, y añade todos los casos límite que consideres.  
- Los tests estaran en un fichero tests-iniciales.test.ts en la carpeta backend/src/tests

Preguntame cualquier cosa que consideres necesario para aclarar y hacer bien el trabajo




# PLAN DE TRABAJO QUE GENERO CURSOR

## Contexto

- Stack: Node + TS + Express + Prisma + Jest/ts-jest. Ya hay `jest`, `ts-jest`, `@types/jest` y `jest.config.js` con preset ts-jest en [backend/package.json](backend/package.json) y [backend/jest.config.js](backend/jest.config.js).
- Flujo objetivo: [backend/src/presentation/controllers/candidateController.ts](backend/src/presentation/controllers/candidateController.ts) -> [backend/src/application/services/candidateService.ts](backend/src/application/services/candidateService.ts) -> modelos en [backend/src/domain/models/](backend/src/domain/models).
- Decision tomada: refactor minimo a singleton de Prisma + mock con `jest-mock-extended` (estilo Prisma blog). Familia frontend = nivel controller con req/res mock.

## 1) Dependencia y configuracion

- Instalar como devDependency en `backend/`:
  - `jest-mock-extended` (compatible con Jest 29).
- Actualizar [backend/jest.config.js](backend/jest.config.js) para:
  - `clearMocks: true`
  - `setupFilesAfterEach: ['<rootDir>/src/tests/singleton.ts']` (registro del `mockReset` global).

## 2) Refactor minimo: singleton de Prisma

Crear archivo nuevo:

- [backend/src/infrastructure/prismaClient.ts](backend/src/infrastructure/prismaClient.ts)

```ts
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
export default prisma;
```

Reemplazar en los 4 modelos la creacion local del cliente por un import del singleton (cambio de 2 lineas en cada archivo):

- [backend/src/domain/models/Candidate.ts](backend/src/domain/models/Candidate.ts) (lineas 1 y 6)
- [backend/src/domain/models/Education.ts](backend/src/domain/models/Education.ts) (lineas 1 y 3)
- [backend/src/domain/models/WorkExperience.ts](backend/src/domain/models/WorkExperience.ts) (lineas 1 y 3)
- [backend/src/domain/models/Resume.ts](backend/src/domain/models/Resume.ts) (lineas 1 y 3)

De:

```ts
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
```

A:

```ts
import prisma from '../../infrastructure/prismaClient';
```

Justificacion: sin singleton, el `DeepMockProxy<PrismaClient>` no se ve reflejado en cada modelo y los tests del servicio no podrian aserir contra `prisma.candidate.create`.

## 3) Setup del mock (estilo blog Prisma)

Crear:

- [backend/src/tests/singleton.ts](backend/src/tests/singleton.ts)

```ts
import { PrismaClient } from '@prisma/client';
import { mockDeep, mockReset, DeepMockProxy } from 'jest-mock-extended';
import prisma from '../infrastructure/prismaClient';

jest.mock('../infrastructure/prismaClient', () => ({
  __esModule: true,
  default: mockDeep<PrismaClient>(),
}));

beforeEach(() => { mockReset(prismaMock); });
export const prismaMock = prisma as unknown as DeepMockProxy<PrismaClient>;
```

## 4) Suite: [backend/src/tests/tests-iniciales.test.ts](backend/src/tests/tests-iniciales.test.ts)

Estructura propuesta con dos `describe` (una por familia) + fixtures locales.

```mermaid
flowchart LR
  Form[Payload del formulario] --> Ctrl[addCandidateController]
  Ctrl --> Svc[addCandidate service]
  Svc --> Val[validateCandidateData]
  Svc --> Models["Candidate / Education / WorkExperience / Resume"]
  Models --> PrismaMock["prismaMock (DeepMockProxy)"]
```

### Familia A: Recepcion de datos del formulario (controller)

Mockea `addCandidate` del servicio con `jest.mock('../application/services/candidateService')` y testea solo el controller.

Casos:

- 201 cuando `addCandidate` resuelve: responde `{ message: 'Candidate added successfully', data: <candidato> }` y `res.status(201)`.
- 400 cuando `addCandidate` lanza `Error('Invalid email')`: respuesta incluye `error: 'Invalid email'`.
- 400 cuando `addCandidate` rechaza con valor no-Error (string/objeto): respuesta usa `'Unknown error'` (cubre la rama `else` del controller).
- Pasa `req.body` tal cual al servicio (verifica el contrato).
- Caso limite: `req.body` vacio `{}` -> propaga el error del servicio sin tocar la BD.

### Familia B: Guardado en base de datos (servicio con Prisma mock)

Importa `addCandidate` real y usa `prismaMock` para asertar llamadas a `prisma.*.create`.

Casos:

- Happy path minimo: solo campos obligatorios validos -> llama `prismaMock.candidate.create` exactamente 1 vez con `{ firstName, lastName, email, phone, address }` y retorna el candidato simulado.
- Con relaciones completas: payload con `educations[1]`, `workExperiences[1]` y `cv` valido -> verifica:
  - `prismaMock.candidate.create` llamado 1 vez,
  - `prismaMock.education.create`, `prismaMock.workExperience.create` y `prismaMock.resume.create` cada uno con `candidateId` correcto.
- Validacion falla (`firstName` invalido / `email` invalido): rechaza con `Error` y `prismaMock.candidate.create` NO se llama (asegura corto-circuito en validator).
- Email duplicado: `prismaMock.candidate.create.mockRejectedValue({ code: 'P2002' })` -> error con mensaje exacto `'The email already exists in the database'` (logica en [backend/src/application/services/candidateService.ts](backend/src/application/services/candidateService.ts) lineas 47-53).
- Error generico de Prisma: `mockRejectedValue(new Error('boom'))` -> se propaga sin transformacion.
- `cv: {}` (objeto vacio) -> NO se llama `prismaMock.resume.create` (ver guard `Object.keys(...).length > 0`).
- `educations` y `workExperiences` ausentes -> solo se llama `prismaMock.candidate.create`.
- Caso limite con `id` en payload (rama update): `validateCandidateData` retorna sin validar y `Candidate.save()` invoca `prismaMock.candidate.update` en lugar de `create`.

## 5) Buenas practicas aplicadas

- Fixtures en archivo de test (objetos `validCandidate`, `candidateWithRelations`, `invalidCandidate`) para evitar duplicacion.
- `beforeEach` con `mockReset(prismaMock)` y `jest.clearAllMocks()` (configurado globalmente).
- Aserciones especificas: `toHaveBeenCalledTimes`, `toHaveBeenCalledWith` con `expect.objectContaining` para evitar tests fragiles ante campos opcionales.
- AAA explicito (Arrange/Act/Assert) y nombres de tests en presente: `it('crea el candidato cuando el payload es valido')`.
- Sin acceso a la BD real, sin tocar variables de entorno, ejecutables con un solo `npm test` desde `backend/`.

## 6) Verificacion final

- `cd backend && npm install` (para `jest-mock-extended`).
- `cd backend && npm test` -> debe correr [tests-iniciales.test.ts](backend/src/tests/tests-iniciales.test.ts) y pasar todos los casos.
- `npm run build` en `backend/` para confirmar que el refactor del singleton no rompe TypeScript.
