// Détecteur des textes d'écran hors dictionnaire (lot langue-2, D-471 ; SPEC §8 point 12 e). Lit un source TypeScript et
// rend tout texte lisible qui ne passe pas par `t()` : texte JSX, chaîne ou gabarit avec une majuscule, un accent, une
// apostrophe typographique ou une espace, hors classes CSS, comparaisons, clés d'objet, types et importations.
import ts from 'typescript';

export interface TexteBrut {
  texte: string;
  ligne: number;
}

const APPELS_PERMIS =
  /(?:^|\.)(?:t|includes|startsWith|endsWith|getItem|setItem|setAttribute|has|get|querySelector|querySelectorAll|closest|matches|addEventListener|Error|test|exec)$/;
const ATTRIBUTS_TECHNIQUES =
  /^(?:className|d|type|key|name|role|id|to|href|autoComplete|variante|rel|target|accept|transform|lang|data-.*)$/;
const TOUCHES =
  /^(?:Escape|Enter|Tab|Arrow\w+|Home|End|Delete|Shift|F\d+|GET|POST|PATCH|DELETE|PUT|UTC|Content-Type)$/;
/** Mots-outils français : une suite de mots qui en contient un n'est pas une liste de classes. */
const MOT_FRANCAIS =
  /(?:^|[\s,(])(?:le|la|les|de|du|des|en|un|une|et|ou|par|pour|sur|au|aux|avec|sans|non|requis|jours?|mois)(?=$|[\s,):.])/;
/** Propriétés et attributs toujours affichés : tout texte y est lisible, même un seul mot en minuscules. */
const PROPRIETES_AFFICHEES =
  /^(?:libelle|titre|label|texte|aide|description|legende|title|aria-label)$/;
const LETTRE = /\p{L}/u;

const classes = (t: string): boolean =>
  !MOT_FRANCAIS.test(t) &&
  /[-:[]/.test(t) &&
  t
    .split(/\s+/)
    .filter(Boolean)
    .every((m) => /^[a-z0-9\-:[\]/.%_()#&>=,!{}*'"|$+]+$/.test(m));

export function trouverTextesBruts(source: string, tsx: boolean): TexteBrut[] {
  const fichier = ts.createSourceFile(
    'source',
    source,
    ts.ScriptTarget.Latest,
    true,
    tsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const trouves: TexteBrut[] = [];
  const noter = (n: ts.Node, texte: string) =>
    trouves.push({
      texte,
      ligne: fichier.getLineAndCharacterOfPosition(n.getStart()).line + 1,
    });
  const lisible = (texte: string): boolean =>
    LETTRE.test(texte) &&
    /[A-ZÀ-Ý]|[à-ÿ’…]| /.test(texte) &&
    !classes(texte) &&
    !TOUCHES.test(texte);
  /** Un mot affiché quoi qu'il contienne : propriété affichée, ou l'autre branche d'un choix est `t(…)`. */
  const affiche = (n: ts.Node): boolean => {
    const p = n.parent;
    if (ts.isPropertyAssignment(p) || ts.isJsxAttribute(p)) {
      return PROPRIETES_AFFICHEES.test(p.name.getText());
    }
    if (!ts.isConditionalExpression(p) || p.condition === n) return false;
    const autre = p.whenTrue === n ? p.whenFalse : p.whenTrue;
    return ts.isCallExpression(autre) && autre.expression.getText() === 't';
  };
  const permis = (n: ts.Node): boolean => {
    const p = n.parent;
    if (
      ts.isImportDeclaration(p) ||
      ts.isExportDeclaration(p) ||
      ts.isLiteralTypeNode(p) ||
      ts.isCaseClause(p) ||
      ts.isElementAccessExpression(p) ||
      ts.isTaggedTemplateExpression(p) ||
      (ts.isPropertyAssignment(p) && p.name === n) ||
      (ts.isBinaryExpression(p) && /^[!=]==$/.test(p.operatorToken.getText()))
    ) {
      return true;
    }
    if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
      return APPELS_PERMIS.test(p.expression.getText());
    }
    const attribut = ts.isJsxAttribute(p)
      ? p
      : ts.isJsxExpression(p) && ts.isJsxAttribute(p.parent)
        ? p.parent
        : null;
    return attribut !== null && ATTRIBUTS_TECHNIQUES.test(attribut.name.getText());
  };
  const visiter = (n: ts.Node): void => {
    if (ts.isJsxText(n)) {
      if (LETTRE.test(n.text)) noter(n, n.text.replace(/\s+/g, ' ').trim());
    } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (LETTRE.test(n.text) && (affiche(n) || (lisible(n.text) && !permis(n)))) noter(n, n.text);
    } else if (ts.isTemplateExpression(n)) {
      const fixe = n.head.text + n.templateSpans.map((s) => s.literal.text).join('');
      const adresse = /^\/|^\?|T00:00/.test(fixe) || /[?&]\w+=/.test(fixe);
      if (lisible(fixe) && !adresse && !permis(n)) {
        noter(n, n.head.text + n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join(''));
      }
    }
    ts.forEachChild(n, visiter);
  };
  visiter(fichier);
  return trouves;
}
