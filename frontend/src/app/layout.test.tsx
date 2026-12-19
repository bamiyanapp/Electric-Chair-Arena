import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import RootLayout, { metadata, viewport } from "./layout";

// ルートレイアウト（issue #589）。CSP meta・セーフエリア・SW登録の
// 土台が消えないよう固定する。page.tsx（#615）には触れない。
describe("RootLayout (issue #589)", () => {
  it("viewport-fit=coverでセーフエリアを有効にする", () => {
    expect(viewport).toMatchObject({ width: "device-width", initialScale: 1, viewportFit: "cover" });
  });

  it("タイトル・説明・アイコンをmetadataで宣言する", () => {
    expect(metadata.title).toBe("Electric Chair Arena");
    expect(metadata.description).toBeTruthy();
    expect(metadata.icons).toBeTruthy();
  });

  it("lang=ja・CSP meta・SW登録スクリプト・childrenを描画する", () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <p>本文</p>
      </RootLayout>
    );
    expect(html).toContain('lang="ja"');
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("default-src");
    expect(html).toContain("serviceWorker");
    expect(html).toContain("/sw.js");
    expect(html).toContain("本文");
    // CSP metaは後続リソースより前（head先頭側）に置く
    expect(html.indexOf("Content-Security-Policy")).toBeLessThan(html.indexOf("serviceWorker"));
  });
});
