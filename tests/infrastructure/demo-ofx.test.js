import { OfxParser } from '../../src/infrastructure/parsers/ofx-parser.js';
import { DEMO_OFX } from '../../src/infrastructure/demo/demo-ofx.js';

describe('demo OFX', () => {
  it('gera um extrato válido com receitas, despesas, transferência, estorno e investimento', async () => {
    const result = await new OfxParser().parse(DEMO_OFX);

    expect(result.account).toMatchObject({
      currency: 'BRL',
      bankCode: '001',
      accountNumber: '12345-6',
    });
    expect(result.records.length).toBeGreaterThan(30);
    expect(result.records.some((record) => record.type === 'TRANSFER')).toBe(true);
    expect(result.records.some((record) => record.description.includes('Estorno'))).toBe(true);
    expect(result.records.some((record) => record.description.includes('Aporte'))).toBe(true);
    expect(result.warnings).toEqual([]);
  });
});
