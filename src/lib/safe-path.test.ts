import test from "node:test";
import assert from "node:assert/strict";
import { safeInternalPath } from "./safe-path";

test("safeInternalPath mantém caminhos internos e barra os externos", () => {
  for (const ok of ["/dashboard", "/mensagens/abc?x=1#y", "/"]) assert.equal(safeInternalPath(ok), ok);
  for (const bad of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n\\evil.com", "https://evil.com", "javascript:alert(1)", "", null, undefined])
    assert.equal(safeInternalPath(bad), "/dashboard", String(bad));
});
