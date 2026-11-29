import { ParseError } from '../../src/core/errors.js';
import { OfxParser } from '../../src/infrastructure/parsers/ofx-parser.js';
import { OFX_SGML_SAMPLE, OFX_WITH_INVALID_DATE, OFX_XML_SAMPLE } from '../fixtures/ofx-samples.js';

describe('OfxParser', () => {
  const parser = new OfxParser();

  it('valida a extensão sem diferenciar maiúsculas de minúsculas', () => {
    expect(parser.canParse('extrato.ofx')).toBe(true);
    expect(parser.canParse('EXTRATO.OFX')).toBe(true);
    expect(parser.canParse('extrato.qfx')).toBe(true);
    expect(parser.canParse('EXTRATO.QFX')).toBe(true);
    expect(parser.canParse('extrato.csv')).toBe(false);
    expect(parser.canParse('')).toBe(false);
  });

  it('decodifica bytes em Windows-1252 antes de interpretar', async () => {
    const bytes = Buffer.from(OFX_SGML_SAMPLE, 'latin1');
    const result = await parser.parse(bytes);

    expect(result.records[0].description).toBe('Salário & bônus');
    expect(result.metadata).toMatchObject({
      charset: 'windows-1252',
      declaredCharset: '1252',
      charsetSource: 'CHARSET',
      charsetFallback: false,
    });
  });

  it('lê o saldo contábil (LEDGERBAL) e a data de referência', async () => {
    const result = await parser.parse(`<OFX>
<CURDEF>BRL
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20240115120000[-3:BRT]
<TRNAMT>100.00
<FITID>tx-1
<MEMO>Salário
</STMTTRN>
<LEDGERBAL>
<BALAMT>2500.75
<DTASOF>20240131
</LEDGERBAL>
</OFX>`);

    expect(result.ledgerBalance).toBe(2500.75);
    expect(result.ledgerDate.toISOString()).toBe('2024-01-31T00:00:00.000Z');
  });

  it('ignora LEDGERBAL incompleto sem quebrar a importação', async () => {
    const result = await parser.parse(`<OFX>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20240115120000[-3:BRT]
<TRNAMT>100.00
<MEMO>Salário
</STMTTRN>
<LEDGERBAL>
<BALAMT>abc
<DTASOF>20240131
</LEDGERBAL>
</OFX>`);

    expect(result.ledgerBalance).toBeNull();
    expect(result.ledgerDate).toBeNull();
  });

  it('interpreta OFX SGML, cabeçalho, conta e entidades', async () => {
    const result = await parser.parse(OFX_SGML_SAMPLE);

    expect(result.metadata.ofxHeader).toMatchObject({
      OFXHEADER: '100',
      DATA: 'OFXSGML',
      VERSION: '102',
    });
    expect(result.account).toMatchObject({
      currency: 'BRL',
      bankCode: '001',
      branch: '1234',
      accountNumber: '56789-0',
      accountType: 'CHECKING',
    });
    expect(result.records).toHaveLength(3);
    expect(result.records[0]).toMatchObject({
      amount: '1500.50',
      description: 'Salário & bônus',
      type: 'CREDIT',
      id: 'tx-1',
    });
    expect(result.records[0].postedAt.toISOString()).toBe('2024-01-15T12:00:00.000Z');
    expect(result.warnings).toEqual([]);
  });

  it('preserva o dia local mesmo em horários próximos da meia-noite', async () => {
    const result = await parser.parse(`<OFX>
<CURDEF>BRL
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20240115230000[-3:BRT]
<TRNAMT>-10.00
<MEMO>Noturno
</STMTTRN>
</OFX>`);

    expect(result.records[0].postedAt.toISOString()).toBe('2024-01-15T23:00:00.000Z');
  });

  it('interpreta OFX em XML com tags fechadas', async () => {
    const result = await parser.parse(OFX_XML_SAMPLE);

    expect(result.account.currency).toBe('USD');
    expect(result.records).toHaveLength(1);
    expect(result.records[0].description).toBe('Reembolso');
    expect(result.records[0].postedAt.toISOString()).toBe('2024-02-01T00:00:00.000Z');
  });

  it('ignora transações com data inválida e registra um aviso', async () => {
    const result = await parser.parse(OFX_WITH_INVALID_DATE);

    expect(result.records).toHaveLength(1);
    expect(result.records[0].id).toBe('valid');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('bad-date');
  });

  it('rejeita conteúdo vazio ou sem estrutura OFX', async () => {
    await expect(parser.parse('')).rejects.toBeInstanceOf(ParseError);
    await expect(parser.parse('conteúdo qualquer')).rejects.toBeInstanceOf(ParseError);
  });

  it('rejeita OFX sem transações', async () => {
    await expect(parser.parse('<OFX><CURDEF>BRL</CURDEF></OFX>')).rejects.toBeInstanceOf(
      ParseError,
    );
  });
});
