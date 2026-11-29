import { MAX_OFX_FILE_BYTES, ParseOfxFile } from '../../src/application/usecases/parse-ofx-file.js';
import { ParseError, UnsupportedFileError, ValidationError } from '../../src/core/errors.js';
import { InMemoryTransactionRepository } from '../../src/infrastructure/repositories/in-memory-transaction-repository.js';

function ofxFile(name = 'extrato.ofx', content = 'conteúdo') {
  return {
    name,
    text: jest.fn().mockResolvedValue(content),
  };
}

function parserReturning(payload) {
  return {
    canParse: jest.fn(() => true),
    parse: jest.fn().mockResolvedValue(payload),
  };
}

const validPayload = {
  account: {
    currency: 'BRL',
    bankCode: '001',
    branch: '1234',
    accountNumber: '56789-0',
  },
  records: [
    {
      amount: '1000,00',
      description: 'Salário',
      postedAt: '2024-01-05T00:00:00.000Z',
      type: 'CREDIT',
      id: '1',
    },
    {
      amount: '-200.50',
      description: 'Mercado',
      postedAt: '2024-01-06T00:00:00.000Z',
      type: 'DEBIT',
      id: '2',
    },
  ],
  warnings: [],
};

describe('ParseOfxFile', () => {
  it('converte registros em entidades, calcula o resumo e persiste no repositório', async () => {
    const repository = new InMemoryTransactionRepository();
    const useCase = new ParseOfxFile({ parser: parserReturning(validPayload), repository });

    const result = await useCase.execute(ofxFile());

    expect(result.account.displayLabel).toContain('Conta 56789-0');
    expect(result.transactions).toHaveLength(2);
    expect(result.summary.totalIncome).toBe(1000);
    expect(result.summary.totalExpenses).toBe(200.5);
    expect(result.summary.balance).toBe(799.5);
    expect(result.duplicates).toBe(0);
    expect(repository.all()).toHaveLength(2);
  });

  it('inclui hash e tamanho do arquivo no resultado', async () => {
    const useCase = new ParseOfxFile({ parser: parserReturning(validPayload) });
    const file = {
      name: 'extrato.ofx',
      size: 12,
      arrayBuffer: jest.fn().mockResolvedValue(new TextEncoder().encode('conteúdo ofx').buffer),
    };

    const result = await useCase.execute(file);

    expect(result.fileName).toBe('extrato.ofx');
    expect(result.fileSize).toBe(12);
    expect(result.fileHash).toMatch(/^[a-f0-9]{64}$/);
    expect(result.rawContent).toBeInstanceOf(ArrayBuffer);
  });

  it('preserva o saldo contábil do parser', async () => {
    const payload = {
      ...validPayload,
      ledgerBalance: 799.5,
      ledgerDate: new Date('2024-01-31T00:00:00.000Z'),
    };
    const useCase = new ParseOfxFile({ parser: parserReturning(payload) });

    const result = await useCase.execute(ofxFile());

    expect(result.ledgerBalance).toBe(799.5);
    expect(result.ledgerDate.toISOString()).toBe('2024-01-31T00:00:00.000Z');
  });

  it('remove duplicatas pelo FITID e informa a quantidade', async () => {
    const payload = {
      ...validPayload,
      records: [...validPayload.records, { ...validPayload.records[0] }],
    };
    const repository = new InMemoryTransactionRepository();
    const useCase = new ParseOfxFile({ parser: parserReturning(payload), repository });

    const result = await useCase.execute(ofxFile());

    expect(result.transactions).toHaveLength(2);
    expect(result.duplicates).toBe(1);
    expect(repository.all()).toHaveLength(2);
  });

  it('não deduplica transações sem FITID', async () => {
    const payload = {
      account: {},
      records: [
        { amount: 10, description: 'Café', postedAt: '2024-01-01', type: 'DEBIT' },
        { amount: 10, description: 'Café', postedAt: '2024-01-01', type: 'DEBIT' },
      ],
    };
    const useCase = new ParseOfxFile({ parser: parserReturning(payload) });

    const result = await useCase.execute(ofxFile());

    expect(result.transactions).toHaveLength(2);
    expect(result.duplicates).toBe(0);
  });

  it('ignora registros inválidos e devolve avisos', async () => {
    const payload = {
      ...validPayload,
      records: [
        ...validPayload.records,
        { amount: 'abc', description: 'Inválida', postedAt: '2024-01-07', type: 'DEBIT' },
      ],
    };
    const useCase = new ParseOfxFile({ parser: parserReturning(payload) });

    const result = await useCase.execute(ofxFile());

    expect(result.transactions).toHaveLength(2);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('valor inválido');
  });

  it('rejeita extensões diferentes de .ofx', async () => {
    const parser = {
      canParse: jest.fn(() => false),
      parse: jest.fn(),
    };
    const useCase = new ParseOfxFile({ parser });

    await expect(useCase.execute(ofxFile('extrato.csv'))).rejects.toBeInstanceOf(
      UnsupportedFileError,
    );
    expect(parser.parse).not.toHaveBeenCalled();
  });

  it('entrega os bytes crus ao parser quando o navegador suporta arrayBuffer', async () => {
    const buffer = new ArrayBuffer(16);
    const parser = parserReturning(validPayload);
    const file = {
      name: 'extrato.ofx',
      size: buffer.byteLength,
      arrayBuffer: jest.fn().mockResolvedValue(buffer),
    };
    const useCase = new ParseOfxFile({ parser });

    await useCase.execute(file);

    expect(parser.parse).toHaveBeenCalledWith(buffer);
  });

  it('rejeita arquivos acima do limite sem lê-los', async () => {
    const file = {
      name: 'extrato.ofx',
      size: MAX_OFX_FILE_BYTES + 1,
      text: jest.fn(),
      arrayBuffer: jest.fn(),
    };
    const useCase = new ParseOfxFile({ parser: parserReturning(validPayload) });

    await expect(useCase.execute(file)).rejects.toBeInstanceOf(ParseError);
    expect(file.arrayBuffer).not.toHaveBeenCalled();
    expect(file.text).not.toHaveBeenCalled();
  });

  it('rejeita buffer vazio', async () => {
    const file = {
      name: 'extrato.ofx',
      size: 0,
      arrayBuffer: jest.fn().mockResolvedValue(new ArrayBuffer(0)),
    };
    const useCase = new ParseOfxFile({ parser: parserReturning(validPayload) });

    await expect(useCase.execute(file)).rejects.toBeInstanceOf(ParseError);
  });

  it('rejeita arquivos vazios', async () => {
    const useCase = new ParseOfxFile({ parser: parserReturning(validPayload) });

    await expect(useCase.execute(ofxFile('extrato.ofx', '   '))).rejects.toBeInstanceOf(ParseError);
  });

  it('rejeita payload sem nenhuma transação válida', async () => {
    const payload = {
      account: {},
      records: [{ amount: 'x', description: 'X', postedAt: 'data' }],
    };
    const useCase = new ParseOfxFile({ parser: parserReturning(payload) });

    await expect(useCase.execute(ofxFile())).rejects.toBeInstanceOf(ParseError);
  });

  it('valida a presença de um parser', () => {
    expect(() => new ParseOfxFile({})).toThrow(ValidationError);
  });

  it('propaga erros de leitura como ParseError', async () => {
    const useCase = new ParseOfxFile({ parser: parserReturning(validPayload) });
    const file = { name: 'extrato.ofx', text: jest.fn().mockRejectedValue(new Error('IO')) };

    await expect(useCase.execute(file)).rejects.toBeInstanceOf(ParseError);
  });
});
