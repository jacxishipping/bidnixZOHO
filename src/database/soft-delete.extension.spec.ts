import {
  applySoftDeleteFilter,
  SOFT_DELETE_MODELS,
  softDeleteWhere,
} from './soft-delete.extension';

describe('soft-delete read filter', () => {
  it.each([...SOFT_DELETE_MODELS])('excludes deleted %s rows by default', (model) => {
    expect(applySoftDeleteFilter(model, { where: { dealerId: 'dealer-1' } })).toEqual({
      where: { dealerId: 'dealer-1', deletedAt: null },
    });
  });

  it('keeps an explicit deletedAt filter', () => {
    expect(
      applySoftDeleteFilter('AuctionAccount', { where: { deletedAt: { not: null } } }),
    ).toEqual({ where: { deletedAt: { not: null } } });
  });

  it('does not mutate the caller arguments', () => {
    const args = { where: { id: 'account-1' } };

    applySoftDeleteFilter('AuctionAccount', args);

    expect(args).toEqual({ where: { id: 'account-1' } });
  });

  it('leaves models without soft delete untouched', () => {
    const args = { where: { id: 'grant-1' } };

    expect(applySoftDeleteFilter('AuctionAccountAccessGrant', args)).toBe(args);
  });

  it('handles a missing where clause', () => {
    expect(softDeleteWhere()).toEqual({ deletedAt: null });
    expect(applySoftDeleteFilter('Customer', {})).toEqual({ where: { deletedAt: null } });
  });
});
