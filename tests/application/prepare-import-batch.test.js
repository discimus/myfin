import { PrepareImportBatch } from '../../src/application/usecases/prepare-import-batch.js';
import { ParseError } from '../../src/core/errors.js';

/**
 * @param {{
 *   bankCode?: string,
 *   branch?: string,
 *   accountNumber?: string,
 *   currency?: string,
 *   accountType?: string,
 *   name?: string,
 *   fileHash?: string,
 *   fileName?: string,
 *   transactions?: Array<{ id?: string, isoDate: string, amount: number }>
 * }} [input]
 */
function parsedStatement({
  bankCode = '001',
  branch = '1234',
  accountNumber = '12345-6',
  currency = 'BRL',
  accountType = 'CHECKING',
  name = '',
  fileHash = 'hash-1',
  fileName = 'extrato.ofx',
  transactions = [
    { id: 'fitid-1', isoDate: '2024-01-15', amount: 2500 },
    { id: 'fitid-2', isoDate: '2024-01-10', amount: -120 },
  ],
} = {}) {
  return {
    account: { bankCode, branch, accountNumber, currency, accountType, name },
    transactions,
    warnings: [],
    duplicates: 0,
    metadata: {},
    ledgerBalance: 2380,
    ledgerDate: '2024-01-31',
    fileName,
    fileSize: 1024,
    fileHash,
    rawContent: '',
  };
}

/**
 * @param {Record<string, Object|Error>} results
 * @param {{ maxFiles?: number, maxBytes?: number }} [limits]
 */
function builder(results, limits = {}) {
  return new PrepareImportBatch({
    parseOfxFile: {
      async execute(file) {
        const result = results[file.name];

        if (result instanceof Error) {
          throw result;
        }

        if (!result) {
          throw new Error(`Resultado ausente para ${file.name}`);
        }

        return result;
      },
    },
    ...limits,
  });
}

/**
 * @param {string} name
 * @param {number} [size]
 */
function file(name, size = 1024) {
  return { name, size };
}

describe('PrepareImportBatch', () => {
  describe('validate', () => {
    it('rejeita lote vazio', () => {
      const validation = builder({}).validate([]);

      expect(validation).toEqual({
        valid: false,
        message: 'Selecione ao menos um arquivo OFX.',
      });
    });

    it('rejeita lote acima do número máximo de arquivos', () => {
      const validation = builder({}, { maxFiles: 2 }).validate([
        file('a.ofx'),
        file('b.ofx'),
        file('c.ofx'),
      ]);

      expect(validation.valid).toBe(false);
      expect(validation.message).toContain('no máximo 2 arquivos');
    });

    it('rejeita lote acima do tamanho total', () => {
      const validation = builder({}, { maxBytes: 10 }).validate([
        file('a.ofx', 6),
        file('b.ofx', 7),
      ]);

      expect(validation.valid).toBe(false);
      expect(validation.message).toContain('limite total');
    });

    it('aceita lote dentro dos limites', () => {
      expect(
        builder({}, { maxFiles: 2, maxBytes: 10 }).validate([file('a.ofx', 5), file('b.ofx', 5)]),
      ).toEqual({ valid: true });
    });

    it('lança erro ao executar um lote inválido', async () => {
      await expect(
        builder({}, { maxFiles: 1 }).execute([file('a.ofx'), file('b.ofx')]),
      ).rejects.toThrow('no máximo 1 arquivos');
    });
  });

  describe('execute', () => {
    it('mantém os arquivos válidos quando um arquivo falha', async () => {
      const prepare = builder({
        'valido.ofx': parsedStatement({ fileHash: 'hash-ok', fileName: 'valido.ofx' }),
        'invalido.ofx': new ParseError('Arquivo inválido.'),
      });

      const { items, groups } = await prepare.execute([file('invalido.ofx'), file('valido.ofx')]);

      expect(items.map((item) => item.status)).toEqual(['error', 'ready']);
      expect(items[0].reason).toBe('parse-error');
      expect(items[0].error).toBeInstanceOf(ParseError);
      expect(items[1].result.fileName).toBe('valido.ofx');
      expect(groups).toHaveLength(1);
      expect(groups[0].items).toEqual([items[1]]);
    });

    it('agrupa arquivos da mesma conta e usa a data da primeira transação', async () => {
      const prepare = builder({
        'janeiro.ofx': parsedStatement({
          fileHash: 'hash-jan',
          fileName: 'janeiro.ofx',
          transactions: [{ id: 'jan-1', isoDate: '2024-01-05', amount: 10 }],
        }),
        'fevereiro.ofx': parsedStatement({
          fileHash: 'hash-fev',
          fileName: 'fevereiro.ofx',
          transactions: [{ id: 'fev-1', isoDate: '2024-02-03', amount: 20 }],
        }),
      });

      const { items, groups } = await prepare.execute([file('janeiro.ofx'), file('fevereiro.ofx')]);

      expect(items.every((item) => item.status === 'ready')).toBe(true);
      expect(items[0].groupKey).toBe(items[1].groupKey);
      expect(groups).toHaveLength(1);
      expect(groups[0].items).toHaveLength(2);
      // O saldo inicial fica um dia antes da transação mais antiga do grupo.
      expect(groups[0].openingDate).toBe('2024-01-04');
    });

    it('agrupa contas diferentes separadamente', async () => {
      const prepare = builder({
        'conta-a.ofx': parsedStatement({ accountNumber: '111-1', fileHash: 'hash-a' }),
        'conta-b.ofx': parsedStatement({ accountNumber: '222-2', fileHash: 'hash-b' }),
      });

      const { items, groups } = await prepare.execute([file('conta-a.ofx'), file('conta-b.ofx')]);

      expect(items[0].groupKey).not.toBe(items[1].groupKey);
      expect(groups).toHaveLength(2);
      expect(groups.map((group) => group.accountData.accountNumber).sort()).toEqual([
        '111-1',
        '222-2',
      ]);
    });

    it('reutiliza a conta existente pelo fingerprint e moeda', async () => {
      const prepare = builder({
        'extrato.ofx': parsedStatement({ fileHash: 'hash-new' }),
      });
      const existingAccount = {
        id: 'acct-existente',
        nickname: 'Conta principal',
        displayLabel: 'Conta principal · Banco 001 · Ag. 1234 · Conta 12345-6 · BRL',
        currency: 'BRL',
        bankCode: '001',
        branch: '1234',
        accountNumber: '12345-6',
        accountType: 'CHECKING',
        toJSON() {
          return { ...this };
        },
      };

      const { groups } = await prepare.execute([file('extrato.ofx')], {
        accounts: [existingAccount],
      });

      expect(groups[0].existing).toBe(true);
      expect(groups[0].accountId).toBe('acct-existente');
      expect(groups[0].nickname).toBe('Conta principal');
    });

    it('marca como duplicado um arquivo já importado na mesma conta', async () => {
      const prepare = builder({
        'extrato.ofx': parsedStatement({
          fileHash: 'hash-repetido',
          transactions: [{ id: 'fitid-1', isoDate: '2024-01-15', amount: 10 }],
        }),
      });
      const existingAccount = {
        id: 'acct-existente',
        nickname: 'Conta',
        displayLabel: 'Conta',
        currency: 'BRL',
        bankCode: '001',
        branch: '1234',
        accountNumber: '12345-6',
        accountType: 'CHECKING',
        toJSON() {
          return { ...this };
        },
      };
      const duplicateImport = {
        id: 'imp-1',
        accountId: 'acct-existente',
        fileHash: 'hash-repetido',
        importedAt: '2024-02-01T12:00:00.000Z',
      };

      const { items } = await prepare.execute([file('extrato.ofx')], {
        accounts: [existingAccount],
        imports: [duplicateImport],
        importTransactions: [
          { accountId: 'acct-existente', fitid: 'fitid-1' },
          { accountId: 'acct-existente', fitid: 'fitid-2' },
        ],
      });

      expect(items[0].status).toBe('duplicate');
      expect(items[0].reason).toBe('duplicate-history');
      expect(items[0].duplicateImport).toBe(duplicateImport);
      expect(items[0].historyDuplicates).toBe(1);
    });

    it('deduplica o mesmo arquivo repetido dentro do lote', async () => {
      const statement = parsedStatement({ fileHash: 'hash-repetido' });
      const prepare = builder({
        'primeiro.ofx': statement,
        'segundo.ofx': { ...statement, fileName: 'segundo.ofx' },
      });

      const { items, groups } = await prepare.execute([file('primeiro.ofx'), file('segundo.ofx')]);

      expect(items.map((item) => item.status)).toEqual(['ready', 'duplicate']);
      expect(items[1].reason).toBe('duplicate-batch');
      expect(groups[0].items).toHaveLength(1);
    });

    it('não considera duplicado um arquivo de conta diferente', async () => {
      const prepare = builder({
        'conta-b.ofx': parsedStatement({
          accountNumber: '999-9',
          fileHash: 'hash-repetido',
        }),
      });

      const { items } = await prepare.execute([file('conta-b.ofx')], {
        accounts: [
          {
            id: 'acct-a',
            currency: 'BRL',
            bankCode: '001',
            branch: '1234',
            accountNumber: '12345-6',
          },
        ],
        imports: [{ id: 'imp-1', accountId: 'acct-a', fileHash: 'hash-repetido' }],
      });

      expect(items[0].status).toBe('ready');
    });

    it('preserva o nome do arquivo, tamanho e duração de cada item', async () => {
      const prepare = builder({
        'extrato.ofx': parsedStatement({ fileName: 'extrato.ofx' }),
      });

      const { items } = await prepare.execute([file('extrato.ofx', 2048)]);

      expect(items[0]).toMatchObject({
        fileName: 'extrato.ofx',
        size: 2048,
        status: 'ready',
      });
      expect(Number.isInteger(items[0].durationMs)).toBe(true);
    });
  });
});
