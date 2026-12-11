/**
 * Import de police par la racine du paquet (main.tsx) : son nom ne finit pas par « .css », la déclaration
 * `*.css` de vite/client ne le couvre donc pas. Module à effet de bord seulement (aucune valeur exportée).
 */
declare module '@fontsource-variable/big-shoulders-display';
