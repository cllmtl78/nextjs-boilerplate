import {test} from "node:test";
import assert from "node:assert/strict";
import {cleanWireText,wireHtmlToText} from "./wire-text";

test("Global headline, paragraphs and bullet lines survive client cleanup",()=>{
 const text="Başlık\n\n112 milyon sözleşme.\n\n🔸 İşlem hacmi: %53\n🔸 S&P 500: -%4,4\n🔸 VIX: Mart ayından bu yana en yüksek seviye";
 assert.equal(cleanWireText(text+"\n(@WalterBloomberg) https://example.com ***"),text);
 assert.equal(cleanWireText("• Bir\n• İki"),"• Bir\n• İki");
});

test("HTML line breaks and CRLF are preserved as newlines",()=>{
 assert.equal(wireHtmlToText("<b>Başlık</b><br><br>Gövde<br>🔸 Madde"),"Başlık\n\nGövde\n🔸 Madde");
 assert.equal(cleanWireText("Başlık\r\n\r\nGövde"),"Başlık\n\nGövde");
});


test("ApeWire cleanup drops tags and handles while preserving money and paragraphs", async () => {
 const {cleanApeWireText}=await import("./wire-text");
 assert.equal(cleanApeWireText("Losses reached $4B\n\n$BTC $MSTR\n@apewirenews"),"Losses reached $4B");
 assert.equal(cleanApeWireText("Revenue $54.9B, up 4.2%. $NVDA @source"),"Revenue $54.9B, up 4.2%.");
 assert.equal(cleanApeWireText("Başlık\n\n🔸 İlk madde\n🔸 İkinci madde\n\n@apewirenews"),"Başlık\n\n🔸 İlk madde\n🔸 İkinci madde");
});
