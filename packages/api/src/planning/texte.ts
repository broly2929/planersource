/** Aucun caractère de contrôle (SEC-68, SEC-174) : le NUL fait refuser l'écriture par PostgreSQL (500). */
export const SANS_CONTROLE = /^[^\u0000-\u001f\u007f-\u009f]*$/;
