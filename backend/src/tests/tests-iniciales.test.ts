import { Request, Response } from 'express';

import { prismaMock } from './singleton';
import * as candidateService from '../application/services/candidateService';
import { addCandidate } from '../application/services/candidateService';
import { addCandidateController } from '../presentation/controllers/candidateController';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const validCandidate = {
    firstName: 'John',
    lastName: 'Doe',
    email: 'john.doe@example.com',
    phone: '666123456',
    address: 'Calle Falsa 123',
};

const candidateWithRelations = {
    ...validCandidate,
    educations: [
        {
            institution: 'UC3M',
            title: 'Computer Science',
            startDate: '2010-01-01',
            endDate: '2014-01-01',
        },
    ],
    workExperiences: [
        {
            company: 'Acme',
            position: 'Software Engineer',
            description: 'Built things',
            startDate: '2015-01-01',
            endDate: '2020-01-01',
        },
    ],
    cv: {
        filePath: 'uploads/cv.pdf',
        fileType: 'application/pdf',
    },
};

const buildPersistedCandidate = (overrides: Partial<typeof validCandidate> & { id?: number } = {}) => ({
    id: 1,
    firstName: validCandidate.firstName,
    lastName: validCandidate.lastName,
    email: validCandidate.email,
    phone: validCandidate.phone,
    address: validCandidate.address,
    ...overrides,
});

// ---------------------------------------------------------------------------
// Familia A: Recepcion de datos del formulario (controller)
//   Mockeamos `addCandidate` para aislar la capa de presentacion y verificar
//   que el controller traduce correctamente el resultado del servicio en la
//   respuesta HTTP.
// ---------------------------------------------------------------------------

describe('Familia A: addCandidateController (recepcion del formulario)', () => {
    let jsonMock: jest.Mock;
    let statusMock: jest.Mock;
    let res: Response;
    let serviceSpy: jest.SpyInstance;

    beforeEach(() => {
        jsonMock = jest.fn();
        statusMock = jest.fn().mockReturnValue({ json: jsonMock });
        res = { status: statusMock } as unknown as Response;
    });

    afterEach(() => {
        if (serviceSpy) {
            serviceSpy.mockRestore();
        }
    });

    it('responde 201 con el candidato persistido cuando el servicio resuelve', async () => {
        const persisted = buildPersistedCandidate();
        serviceSpy = jest.spyOn(candidateService, 'addCandidate').mockResolvedValue(persisted as any);
        const req = { body: validCandidate } as Request;

        await addCandidateController(req, res);

        expect(serviceSpy).toHaveBeenCalledTimes(1);
        expect(serviceSpy).toHaveBeenCalledWith(validCandidate);
        expect(statusMock).toHaveBeenCalledWith(201);
        expect(jsonMock).toHaveBeenCalledWith({
            message: 'Candidate added successfully',
            data: persisted,
        });
    });

    it('reenvia req.body tal cual al servicio (contrato de entrada)', async () => {
        serviceSpy = jest.spyOn(candidateService, 'addCandidate').mockResolvedValue(buildPersistedCandidate() as any);
        const req = { body: candidateWithRelations } as Request;

        await addCandidateController(req, res);

        expect(serviceSpy).toHaveBeenCalledWith(candidateWithRelations);
    });

    it('responde 400 con el mensaje del Error cuando el servicio falla con Error', async () => {
        serviceSpy = jest.spyOn(candidateService, 'addCandidate').mockRejectedValue(new Error('Invalid email'));
        const req = { body: { ...validCandidate, email: 'no-es-email' } } as Request;

        await addCandidateController(req, res);

        expect(statusMock).toHaveBeenCalledWith(400);
        expect(jsonMock).toHaveBeenCalledWith({
            message: 'Error adding candidate',
            error: 'Invalid email',
        });
    });

    it("responde 400 con 'Unknown error' si el servicio rechaza con un valor que no es Error", async () => {
        serviceSpy = jest.spyOn(candidateService, 'addCandidate').mockRejectedValue('boom-string');
        const req = { body: validCandidate } as Request;

        await addCandidateController(req, res);

        expect(statusMock).toHaveBeenCalledWith(400);
        expect(jsonMock).toHaveBeenCalledWith({
            message: 'Error adding candidate',
            error: 'Unknown error',
        });
    });

    it('propaga el rechazo del servicio cuando el body llega vacio (no toca BD)', async () => {
        serviceSpy = jest.spyOn(candidateService, 'addCandidate').mockRejectedValue(new Error('Invalid name'));
        const req = { body: {} } as Request;

        await addCandidateController(req, res);

        expect(serviceSpy).toHaveBeenCalledWith({});
        expect(statusMock).toHaveBeenCalledWith(400);
        expect(prismaMock.candidate.create).not.toHaveBeenCalled();
    });
});

// ---------------------------------------------------------------------------
// Familia B: Guardado en base de datos (servicio + Prisma mockeado)
//   Usamos el `addCandidate` REAL y mockeamos el cliente Prisma para asertar
//   que el flujo persiste correctamente al candidato y sus relaciones.
// ---------------------------------------------------------------------------

describe('Familia B: addCandidate (guardado en BD con Prisma mockeado)', () => {
    it('persiste solo los campos del candidato cuando no hay relaciones (happy path)', async () => {
        const persisted = buildPersistedCandidate();
        prismaMock.candidate.create.mockResolvedValue(persisted as any);

        const result = await addCandidate(validCandidate);

        expect(result).toEqual(persisted);
        expect(prismaMock.candidate.create).toHaveBeenCalledTimes(1);
        expect(prismaMock.candidate.create).toHaveBeenCalledWith({
            data: {
                firstName: validCandidate.firstName,
                lastName: validCandidate.lastName,
                email: validCandidate.email,
                phone: validCandidate.phone,
                address: validCandidate.address,
            },
        });
        expect(prismaMock.education.create).not.toHaveBeenCalled();
        expect(prismaMock.workExperience.create).not.toHaveBeenCalled();
        expect(prismaMock.resume.create).not.toHaveBeenCalled();
    });

    it('persiste candidato + educations + workExperiences + cv asignando candidateId', async () => {
        const persisted = buildPersistedCandidate({ id: 42 });
        prismaMock.candidate.create.mockResolvedValue(persisted as any);
        prismaMock.education.create.mockResolvedValue({ id: 100 } as any);
        prismaMock.workExperience.create.mockResolvedValue({ id: 200 } as any);
        prismaMock.resume.create.mockResolvedValue({ id: 300 } as any);

        await addCandidate(candidateWithRelations);

        expect(prismaMock.candidate.create).toHaveBeenCalledTimes(1);

        expect(prismaMock.education.create).toHaveBeenCalledTimes(1);
        expect(prismaMock.education.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                institution: 'UC3M',
                title: 'Computer Science',
                candidateId: 42,
                startDate: new Date('2010-01-01'),
                endDate: new Date('2014-01-01'),
            }),
        });

        expect(prismaMock.workExperience.create).toHaveBeenCalledTimes(1);
        expect(prismaMock.workExperience.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                company: 'Acme',
                position: 'Software Engineer',
                description: 'Built things',
                candidateId: 42,
                startDate: new Date('2015-01-01'),
                endDate: new Date('2020-01-01'),
            }),
        });

        expect(prismaMock.resume.create).toHaveBeenCalledTimes(1);
        expect(prismaMock.resume.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                filePath: 'uploads/cv.pdf',
                fileType: 'application/pdf',
                candidateId: 42,
            }),
        });
    });

    it('rechaza y NO toca la BD cuando la validacion falla por email invalido', async () => {
        const invalid = { ...validCandidate, email: 'no-es-email' };

        await expect(addCandidate(invalid)).rejects.toThrow(/Invalid email/);
        expect(prismaMock.candidate.create).not.toHaveBeenCalled();
    });

    it('rechaza y NO toca la BD cuando la validacion falla por firstName invalido', async () => {
        const invalid = { ...validCandidate, firstName: 'A' };

        await expect(addCandidate(invalid)).rejects.toThrow(/Invalid name/);
        expect(prismaMock.candidate.create).not.toHaveBeenCalled();
    });

    it("traduce el error P2002 de Prisma a 'The email already exists in the database'", async () => {
        const duplicateError: any = new Error('Unique constraint failed');
        duplicateError.code = 'P2002';
        prismaMock.candidate.create.mockRejectedValue(duplicateError);

        await expect(addCandidate(validCandidate)).rejects.toThrow('The email already exists in the database');
    });

    it('propaga errores genericos de Prisma sin transformarlos', async () => {
        const genericError = new Error('boom');
        prismaMock.candidate.create.mockRejectedValue(genericError);

        await expect(addCandidate(validCandidate)).rejects.toThrow('boom');
    });

    it('no llama resume.create cuando cv es un objeto vacio', async () => {
        const persisted = buildPersistedCandidate();
        prismaMock.candidate.create.mockResolvedValue(persisted as any);

        await addCandidate({ ...validCandidate, cv: {} });

        expect(prismaMock.candidate.create).toHaveBeenCalledTimes(1);
        expect(prismaMock.resume.create).not.toHaveBeenCalled();
    });

    it('persiste varias educations y workExperiences en orden, asignando candidateId a cada una', async () => {
        const persisted = buildPersistedCandidate({ id: 7 });
        prismaMock.candidate.create.mockResolvedValue(persisted as any);
        prismaMock.education.create.mockResolvedValue({ id: 1 } as any);
        prismaMock.workExperience.create.mockResolvedValue({ id: 1 } as any);

        const payload = {
            ...validCandidate,
            educations: [
                { institution: 'UC3M', title: 'CS', startDate: '2010-01-01', endDate: '2014-01-01' },
                { institution: 'MIT', title: 'AI', startDate: '2015-01-01' },
            ],
            workExperiences: [
                { company: 'Acme', position: 'Dev', startDate: '2014-01-01', endDate: '2016-01-01' },
                { company: 'Globex', position: 'Lead', startDate: '2016-02-01' },
            ],
        };

        await addCandidate(payload);

        expect(prismaMock.education.create).toHaveBeenCalledTimes(2);
        expect(prismaMock.workExperience.create).toHaveBeenCalledTimes(2);
        // Todas las llamadas deben llevar el candidateId del candidato persistido
        for (const call of prismaMock.education.create.mock.calls) {
            expect(call[0].data).toEqual(expect.objectContaining({ candidateId: 7 }));
        }
        for (const call of prismaMock.workExperience.create.mock.calls) {
            expect(call[0].data).toEqual(expect.objectContaining({ candidateId: 7 }));
        }
    });

    it('actualiza (no crea) cuando el payload incluye un id existente', async () => {
        const updated = buildPersistedCandidate({ id: 5 });
        prismaMock.candidate.update.mockResolvedValue(updated as any);

        const payload = { id: 5, ...validCandidate };
        const result = await addCandidate(payload);

        expect(result).toEqual(updated);
        expect(prismaMock.candidate.update).toHaveBeenCalledTimes(1);
        expect(prismaMock.candidate.update).toHaveBeenCalledWith({
            where: { id: 5 },
            data: expect.objectContaining({
                firstName: validCandidate.firstName,
                lastName: validCandidate.lastName,
                email: validCandidate.email,
            }),
        });
        expect(prismaMock.candidate.create).not.toHaveBeenCalled();
    });
});
