import {
  extractTransferTarget,
  formatTarget,
  isTransferCandidate,
  matchesRegisteredAccount,
} from '../../src/core/domain/transfer-target.js';

describe('transfer-target', () => {
  it('extrai agência, conta e banco da descrição', () => {
    expect(extractTransferTarget('TED Banco 001 Agência: 655 Conta: 35462431-8')).toEqual({
      bankCode: '001',
      branch: '655',
      accountNumber: '35462431-8',
      raw: 'Banco 001 · Ag. 655 · Conta 35462431-8',
    });
  });

  it('aceita variações de rótulos e ordem invertida', () => {
    expect(extractTransferTarget('Transferência Conta: 35462431-8 Ag. 0655')).toMatchObject({
      branch: '0655',
      accountNumber: '35462431-8',
    });
    expect(extractTransferTarget('PIX C/C 35462431-8 Agência 655')).toMatchObject({
      branch: '655',
      accountNumber: '35462431-8',
    });
  });

  it('faz fallback apenas para o número da conta', () => {
    expect(extractTransferTarget('PIX para Conta 35462431-8')).toMatchObject({
      branch: null,
      accountNumber: '35462431-8',
    });
  });

  it('ignora descrições sem conta reconhecível', () => {
    expect(extractTransferTarget('TED para João')).toBeNull();
    expect(extractTransferTarget('')).toBeNull();
  });

  it('identifica contexto de transferência por tipo ou termo', () => {
    expect(isTransferCandidate({ type: 'TRANSFER', description: 'Saída' })).toBe(true);
    expect(isTransferCandidate({ type: 'XFER', description: 'Saída' })).toBe(true);
    expect(isTransferCandidate({ type: 'DEBIT', description: 'TED Agência 655' })).toBe(true);
    expect(isTransferCandidate({ type: 'DEBIT', description: 'PIX para João' })).toBe(true);
    expect(isTransferCandidate({ type: 'DEBIT', description: 'Compra no mercado' })).toBe(false);
  });

  it('casa agência e conta cadastradas', () => {
    const account = {
      id: 'dest',
      nickname: 'Poupança',
      bankCode: '001',
      branch: '655',
      accountNumber: '35462431-8',
    };
    const target = extractTransferTarget('TED Agência: 655 Conta: 35462431-8');

    expect(matchesRegisteredAccount(target, [account])).toBe(account);
  });

  it('tolera zeros à esquerda e hífen do dígito verificador', () => {
    const account = {
      id: 'dest',
      branch: '0655',
      accountNumber: '354624318',
    };
    const target = extractTransferTarget('TED Ag. 655 Conta: 35462431-8');

    expect(matchesRegisteredAccount(target, [account])).toBe(account);
  });

  it('não casa quando banco ou agência divergem', () => {
    const target = extractTransferTarget('TED Banco 001 Ag. 655 Conta 35462431-8');

    expect(
      matchesRegisteredAccount(target, [
        { id: 'a', bankCode: '341', branch: '655', accountNumber: '35462431-8' },
      ]),
    ).toBeNull();
    expect(
      matchesRegisteredAccount(target, [
        { id: 'a', bankCode: '001', branch: '700', accountNumber: '35462431-8' },
      ]),
    ).toBeNull();
  });

  it('não casa com a própria conta de origem', () => {
    const account = {
      id: 'source',
      branch: '655',
      accountNumber: '35462431-8',
    };
    const target = extractTransferTarget('TED Ag. 655 Conta 35462431-8');

    expect(matchesRegisteredAccount(target, [account], { sourceAccountId: 'source' })).toBeNull();
  });

  it('formata o destino para exibição', () => {
    expect(formatTarget({ bankCode: '001', branch: '655', accountNumber: '35462431-8' })).toBe(
      'Banco 001 · Ag. 655 · Conta 35462431-8',
    );
  });
});
