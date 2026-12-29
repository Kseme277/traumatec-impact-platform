// Lancer : npm run test:align   (Node >= 22, exécute le TypeScript directement)
import test from "node:test";
import assert from "node:assert/strict";
import { alignBlocks, normalizeText, similarText } from "../src/features/documents/alignBlocks.ts";

const B = (...texts) => texts.map((text, i) => ({ id: `b${i}`, text }));

test("ordre simple", () => {
  assert.deepEqual(alignBlocks(["Titre", "Corps"], B("Titre", "Corps")), [0, 1]);
});

test("doublons de texte : alignement séquentiel", () => {
  const dom = ["1", "Nom", "2", "Nom", "3"];
  const blocks = B("1", "Nom", "2", "Nom", "3");
  assert.deepEqual(alignBlocks(dom, blocks), [0, 1, 2, 3, 4]);
});

test("doublons : un paragraphe rendu manquant ne décale pas la suite", () => {
  const dom = ["A", "A", "C"];
  const blocks = B("A", "B", "A", "C");
  assert.deepEqual(alignBlocks(dom, blocks), [0, 2, 3]);
});

test("paragraphes vides ignorés", () => {
  const dom = ["", "Titre", "  ", " ", "Texte", ""];
  assert.deepEqual(alignBlocks(dom, B("Titre", "Texte")), [null, 0, null, null, 1, null]);
});

test("blocs vides ignorés", () => {
  assert.deepEqual(alignBlocks(["Texte"], B("", "Texte")), [1]);
});

test("espaces, tabulations et apostrophes typographiques tolérés", () => {
  assert.deepEqual(alignBlocks(["Date  Ville,  Pays", "L’événement"], B("Date\t Ville, Pays", "L'événement")), [0, 1]);
});

test("bloc sans correspondance dans le rendu : reste libre", () => {
  assert.deepEqual(alignBlocks(["A", "C"], B("A", "zone flottante", "C")), [0, 2]);
});

test("paragraphe rendu sans bloc : null", () => {
  assert.deepEqual(alignBlocks(["A", "inconnu", "C"], B("A", "C")), [0, null, 1]);
});

test("correspondance floue dans un intervalle (texte complété par un champ)", () => {
  const dom = ["Début", "Bienvenue au cours de l'AO Alliance sur les principes", "Fin"];
  const blocks = B("Début", "Bienvenue au cours de l'AO Alliance sur les principes {{Nom}}", "Fin");
  assert.deepEqual(alignBlocks(dom, blocks), [0, 1, 2]);
});

test("pas de faux positif sur des textes courts différents", () => {
  assert.equal(similarText(normalizeText("No."), normalizeText("Nom")), false);
  assert.deepEqual(alignBlocks(["Nom"], B("No.")), [null]);
});

test("entrées vides", () => {
  assert.deepEqual(alignBlocks([], B("A")), []);
  assert.deepEqual(alignBlocks(["A"], []), [null]);
});
