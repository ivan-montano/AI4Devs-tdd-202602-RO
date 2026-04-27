# Cursor Rules: Stack Tecnologico y TDD

Esta guia define como configurar y mantener reglas de Cursor para este repositorio sin depender de `README.md`.

## 1) Objetivo

- Dar contexto estable del stack real del proyecto.
- Forzar una forma de trabajo TDD (Red -> Green -> Refactor).
- Mantener consistencia entre backend y frontend al pedir cambios al agente.

## 2) Ubicacion de reglas

- Carpeta: `.cursor/rules/`
- Archivos creados:
  - `.cursor/rules/stack-tecnologico.mdc`
  - `.cursor/rules/testing-tdd.mdc`

## 3) Stack definido para el agente

Basado en `backend/package.json` y `frontend/package.json`:

- Backend: Node.js, TypeScript, Express, Prisma, Jest, ts-jest.
- Frontend: React + TypeScript, React Router, Testing Library, Jest.
- Persistencia y entorno: PostgreSQL (Docker) + Prisma.

## 4) Comandos de trabajo y pruebas

- Backend:
  - `npm run test` (en `backend/`)
  - `npm run build`
- Frontend:
  - `npm run test` (en `frontend/`)
  - `npm run build`

## 5) Flujo TDD esperado

1. Escribir o ajustar test que falle (Red).
2. Implementar el cambio minimo para pasar (Green).
3. Refactorizar sin romper tests (Refactor).
4. Validar que no hay regresiones en el paquete afectado.

## 6) Mantenimiento

- Si cambia una tecnologia, actualizar primero `stack-tecnologico.mdc`.
- Si cambia la estrategia de pruebas, actualizar `testing-tdd.mdc`.
- Mantener reglas concretas, cortas y accionables.
