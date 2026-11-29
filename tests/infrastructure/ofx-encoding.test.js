import { decodeOfxBuffer, decodeOfxBytes } from '../../src/infrastructure/parsers/ofx-encoding.js';

const SGML_HEADER = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

`;

function latin1(value) {
  return Buffer.from(value, 'latin1');
}

function utf8(value) {
  return new TextEncoder().encode(value);
}

describe('decodeOfxBuffer', () => {
  it('decodifica Windows-1252 declarado no cabeçalho SGML', () => {
    const content = `${SGML_HEADER}<OFX><MEMO>Salário & bônus</MEMO></OFX>`;

    expect(decodeOfxBuffer(latin1(content))).toContain('Salário & bônus');
  });

  it('decodifica UTF-8 sem declaração', () => {
    const content = '<OFX><MEMO>Salário & bônus</MEMO></OFX>';

    expect(decodeOfxBuffer(utf8(content))).toContain('Salário & bônus');
  });

  it('recorre a Windows-1252 quando o arquivo não é UTF-8 válido', () => {
    const content = '<OFX><MEMO>Salário & bônus</MEMO></OFX>';

    expect(decodeOfxBuffer(latin1(content))).toContain('Salário & bônus');
  });

  it('respeita o encoding declarado na declaração XML', () => {
    const content = '<?xml version="1.0" encoding="ISO-8859-1"?><OFX><MEMO>Bônus</MEMO></OFX>';

    expect(decodeOfxBuffer(latin1(content))).toContain('Bônus');
  });

  it('respeita CHARSET:UTF-8', () => {
    const content = `${SGML_HEADER.replace('CHARSET:1252', 'CHARSET:UTF-8')}<OFX><MEMO>Ação</MEMO></OFX>`;

    expect(decodeOfxBuffer(utf8(content))).toContain('Ação');
  });

  it('remove o BOM UTF-8', () => {
    const withBom = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from('<OFX><MEMO>Salário</MEMO></OFX>', 'utf8'),
    ]);

    expect(decodeOfxBuffer(withBom).startsWith('<OFX>')).toBe(true);
  });

  it('aceita Uint8Array e ArrayBuffer', () => {
    const bytes = utf8('<OFX><MEMO>Teste</MEMO></OFX>');
    const view = new Uint8Array(bytes);

    expect(decodeOfxBuffer(view)).toContain('Teste');
    expect(decodeOfxBuffer(view.buffer)).toContain('Teste');
  });

  it('corrige arquivo UTF-8 declarado como 1252', () => {
    const content = `${SGML_HEADER}<OFX><MEMO>Ação coração</MEMO></OFX>`;
    const decoded = decodeOfxBytes(utf8(content));

    expect(decoded.text).toContain('Ação coração');
    expect(decoded).toMatchObject({
      charset: 'utf-8',
      declaredCharset: '1252',
      charsetSource: 'CHARSET',
      charsetFallback: true,
    });
  });

  it('recorre a Windows-1252 quando UTF-8 está declarado mas os bytes não são UTF-8', () => {
    const content = `${SGML_HEADER.replace('CHARSET:1252', 'CHARSET:UTF-8')}<OFX><MEMO>Ação</MEMO></OFX>`;
    const decoded = decodeOfxBytes(latin1(content));

    expect(decoded.text).toContain('Ação');
    expect(decoded).toMatchObject({
      charset: 'windows-1252',
      declaredCharset: 'UTF-8',
      charsetSource: 'CHARSET',
      charsetFallback: true,
    });
  });

  it('trata USASCII como declaração fraca e valida os bytes', () => {
    const header = SGML_HEADER.replace('CHARSET:1252\n', '');
    const content = `${header}<OFX><MEMO>Ação</MEMO></OFX>`;
    const decoded = decodeOfxBytes(utf8(content));

    expect(decoded.text).toContain('Ação');
    expect(decoded).toMatchObject({
      charset: 'utf-8',
      declaredCharset: 'USASCII',
      charsetSource: 'ENCODING',
      charsetFallback: true,
    });
  });

  it('detecta UTF-16 pelo BOM', () => {
    const bytes = Buffer.from('\ufeff<OFX><MEMO>Teste</MEMO></OFX>', 'utf16le');
    const decoded = decodeOfxBytes(bytes);

    expect(decoded.text).toContain('Teste');
    expect(decoded.charset).toBe('utf-16le');
    expect(decoded.charsetSource).toBe('BOM');
  });

  it('rejeita conteúdo que não seja binário', () => {
    expect(() => decodeOfxBuffer('<OFX>')).toThrow(TypeError);
  });
});
