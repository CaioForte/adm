import test from "node:test";
import assert from "node:assert/strict";
import { reconcileAttachmentInventory, ATTACHMENT_RECONCILIATION_STATUSES as S } from "../cloudflare/attachment-reconciliation.js";

const link = (overrides = {}) => ({ eventId:"MTB2026", module:"INSCRICOES", recordId:"Inscrição-001", fileId:"drive-a", ...overrides });

test("reconciliação identifica vínculo íntegro", () => {
  const result = reconcileAttachmentInventory({ eventId:"mtb2026", d1Links:[link()], driveFiles:[link()] });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].status, S.OK);
  assert.equal(result.readOnly, true);
  assert.equal(result.repairPerformed, false);
});

test("identifica vínculo D1 sem arquivo ativo no Drive", () => {
  const result = reconcileAttachmentInventory({ eventId:"MTB2026", d1Links:[link()], driveFiles:[] });
  assert.equal(result.items[0].status, S.D1_LINK_WITHOUT_DRIVE_FILE);
});

test("identifica arquivo ativo sem vínculo D1", () => {
  const result = reconcileAttachmentInventory({ eventId:"MTB2026", d1Links:[], driveFiles:[link()] });
  assert.equal(result.items[0].status, S.DRIVE_FILE_WITHOUT_D1_LINK);
});

test("identifica vínculo repetido em D1", () => {
  const result = reconcileAttachmentInventory({ eventId:"MTB2026", d1Links:[link(),link()], driveFiles:[link()] });
  assert.equal(result.items[0].status, S.DUPLICATE_LINK);
  assert.equal(result.items[1].status, S.DUPLICATE_LINK);
});

test("identifica arquivo repetido no inventário Drive", () => {
  const result = reconcileAttachmentInventory({ eventId:"MTB2026", d1Links:[link()], driveFiles:[link(),link()] });
  assert.equal(result.items[0].status, S.DUPLICATE_DRIVE_FILE);
});

test("identifica fileId encontrado em outra pasta/registro", () => {
  const result = reconcileAttachmentInventory({
    eventId:"MTB2026", d1Links:[link()],
    driveFiles:[link({ module:"DESPESAS", recordId:"Despesa-001" })]
  });
  assert.equal(result.items[0].status, S.WRONG_FOLDER);
});

test("ignora arquivos na lixeira e não cruza eventos", () => {
  const result = reconcileAttachmentInventory({
    eventId:"MTB2026",
    d1Links:[link()],
    driveFiles:[link({ trashed:true }), link({ eventId:"TRAIL2026", fileId:"drive-b" })]
  });
  assert.equal(result.items.find(x => x.fileId === "drive-a").status, S.D1_LINK_WITHOUT_DRIVE_FILE);
  assert.equal(result.items.find(x => x.fileId === "drive-b").status, S.INVALID_REFERENCE);
});

test("marca referências incompletas e exige evento", () => {
  assert.throws(() => reconcileAttachmentInventory({ d1Links:[] }), /eventId é obrigatório/);
  const result = reconcileAttachmentInventory({ eventId:"MTB2026", d1Links:[{ eventId:"MTB2026", fileId:"x" }] });
  assert.equal(result.items[0].status, S.INVALID_REFERENCE);
});

test("não altera entradas fornecidas", () => {
  const d1 = [link()];
  const drive = [link()];
  const beforeD1 = structuredClone(d1);
  const beforeDrive = structuredClone(drive);
  reconcileAttachmentInventory({ eventId:"MTB2026", d1Links:d1, driveFiles:drive });
  assert.deepEqual(d1, beforeD1);
  assert.deepEqual(drive, beforeDrive);
});

test("não marca arquivo compartilhado entre dois atletas da mesma dupla como duplicidade", () => {
  const result = reconcileAttachmentInventory({
    eventId:"MTB2026",
    d1Links:[link({duplicateLink:false})],
    driveFiles:[link()]
  });
  assert.equal(result.items[0].status,S.OK);
});

test("marca duplicidade real identificada dentro do mesmo registro", () => {
  const result = reconcileAttachmentInventory({
    eventId:"MTB2026",
    d1Links:[link({duplicateLink:true})],
    driveFiles:[link()]
  });
  assert.equal(result.items[0].status,S.DUPLICATE_LINK);
});
