import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { SignOptions } from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import type { ExploitantPublic, JetonExploitant } from './types.js';

// Secret de signature des jetons JWT.
// En production, JWT_SECRET DOIT être défini (voir .env). En dev on tolère un défaut.
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-a-changer';
const JWT_EXPIRES_IN = (process.env.JWT_EXPIRES_IN || '7d') as NonNullable<SignOptions['expiresIn']>;

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET doit être défini en production.');
  process.exit(1);
}

export function hacherMotDePasse(motDePasse: string): string {
  return bcrypt.hashSync(motDePasse, 10);
}

export function verifierMotDePasse(motDePasse: string, hash: string): boolean {
  return bcrypt.compareSync(motDePasse, hash);
}

export function signerJeton(exploitant: ExploitantPublic): string {
  return jwt.sign({ id: exploitant.id, email: exploitant.email, nom: exploitant.nom }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });
}

// Un jeton signé avec notre secret contient toujours { id, email, nom } : on le vérifie quand même.
function estJetonExploitant(payload: unknown): payload is JetonExploitant {
  return typeof payload === 'object' && payload !== null && typeof (payload as { id?: unknown }).id === 'number';
}

/**
 * Middleware Express : exige un jeton valide et attache req.exploitant.
 */
export function authRequis(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    res.status(401).json({ error: 'Authentification requise' });
    return;
  }
  let payload: unknown;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    res.status(401).json({ error: 'Session invalide ou expirée' });
    return;
  }
  if (!estJetonExploitant(payload)) {
    res.status(401).json({ error: 'Session invalide ou expirée' });
    return;
  }
  req.exploitant = payload;
  next();
}

/**
 * Exploitant connecté d'une requête passée par `authRequis`.
 * Lève une erreur si le middleware n'a pas été appliqué (erreur de programmation).
 */
export function exploitantConnecte(req: Request): JetonExploitant {
  if (!req.exploitant) throw new Error('authRequis doit précéder cette route');
  return req.exploitant;
}
