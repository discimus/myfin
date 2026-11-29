import { LedgerRepository } from '../../src/core/ports/ledger-repository.js';

describe('LedgerRepository', () => {
  it('exige implementação dos métodos do contrato', async () => {
    const repository = new LedgerRepository();

    await expect(repository.load()).rejects.toThrow('load');
    await expect(repository.saveImport({})).rejects.toThrow('saveImport');
    await expect(repository.saveImportLog({})).rejects.toThrow('saveImportLog');
    await expect(repository.deleteImportLog('x')).rejects.toThrow('deleteImportLog');
    await expect(repository.saveAccount({})).rejects.toThrow('saveAccount');
    await expect(repository.saveSnapshot({})).rejects.toThrow('saveSnapshot');
    await expect(repository.deleteSnapshot('x')).rejects.toThrow('deleteSnapshot');
    await expect(repository.deleteImport('x')).rejects.toThrow('deleteImport');
    await expect(repository.deleteAccount('x')).rejects.toThrow('deleteAccount');
    await expect(repository.clear()).rejects.toThrow('clear');
  });
});
