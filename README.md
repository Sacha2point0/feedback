# Feedback Quest

Jeu mobile d'entraînement au feedback (OSCAR / OSBD), style rétro. Les participants rédigent un feedback sur une situation, une IA le note sur 20 et donne un indice ; 3 essais par cas, puis un exemple de bon feedback.

- Joueur : `/` (ou `/?s=CODE`)
- Formateur : `/formateur` (code `ADMIN_CODE`)

## Lancer en local

    npm install
    npm run build   # génère data/cases.json depuis content/cas.md et content/exemples.json
    npm start

Variables d'environnement : voir `.env.example`.

## Modifier les cas

Éditer `content/cas.md` (situations) et `content/exemples.json` (exemples de bons feedbacks), puis `npm run build`.
