// Els dos primers són els que Next fa servir per defecte (en posar un fitxer de
// configuració propi s'han de tornar a escriure); l'únic d'afegit és mode-clar.
module.exports = {
  plugins: [
    "./postcss/mode-clar.cjs",
    "next/dist/compiled/postcss-flexbugs-fixes",
    ["next/dist/compiled/postcss-preset-env", {
      browsers: ["chrome 64", "edge 79", "firefox 67", "opera 51", "safari 12"],
      autoprefixer: { flexbox: "no-2009" },
      stage: 3,
      features: { "custom-properties": false },
    }],
  ],
};
