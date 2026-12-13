import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crearStore } from "../src/store.js";

test("guarda las citas aunque la carpeta no exista todavía", () => {
  const temporal = mkdtempSync(path.join(tmpdir(), "bot-"));
  try {
    const archivo = path.join(temporal, "data", "citas.json");
    crearStore(archivo).anadirCita({ id: "c1", fecha: "2099-01-05", min: 600, servicio: "corte" });
    assert.equal(crearStore(archivo).citas().length, 1);
  } finally {
    rmSync(temporal, { recursive: true, force: true });
  }
});
