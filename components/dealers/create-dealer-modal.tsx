'use client';

import { FormEvent } from 'react';
import { FilterSelect } from '@/components/shared/filter-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type DealerOwner = {
  id: string;
  name: string;
  email: string;
  role: string;
};

type DealerFormValues = {
  name: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerPassword: string;
};

type DealerCreateValues = {
  name: string;
  ownerName: string;
  ownerEmail: string;
  ownerPassword: string;
};

type DealerEditValues = {
  name: string;
  ownerId: string;
};

type CreateDealerModalProps = {
  open: boolean;
  onClose: () => void;
  owners: DealerOwner[];
  ownersLoading?: boolean;
  mode?: 'create' | 'edit';
  initialValues?: DealerFormValues | null;
  submitting?: boolean;
  onSubmit: (payload: DealerCreateValues | DealerEditValues) => Promise<void>;
};

const emptyValues: DealerFormValues = {
  name: '',
  ownerId: '',
  ownerName: '',
  ownerEmail: '',
  ownerPassword: '',
};

export function CreateDealerModal({
  open,
  onClose,
  owners,
  ownersLoading = false,
  mode = 'create',
  initialValues = null,
  onSubmit,
  submitting = false,
}: CreateDealerModalProps) {
  const values = initialValues ?? emptyValues;

  if (!open) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get('name') ?? '').trim();

    if (mode === 'edit') {
      await onSubmit({
        name,
        ownerId: String(formData.get('ownerId') ?? '').trim(),
      });
    } else {
      await onSubmit({
        name,
        ownerName: String(formData.get('ownerName') ?? '').trim(),
        ownerEmail: String(formData.get('ownerEmail') ?? '').trim(),
        ownerPassword: String(formData.get('ownerPassword') ?? ''),
      });
    }

    onClose();
  };

  const title = mode === 'edit' ? 'Edit Dealer' : 'Create Dealer';
  const submitLabel = mode === 'edit' ? 'Save Changes' : 'Create Dealer';
  const helperText =
    mode === 'edit'
      ? owners.length === 0
        ? 'No dealer-owner accounts are available yet.'
        : 'Select an existing dealer-role user as the account owner.'
      : 'Create the dealership and its owner login in one step.';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <div
        className="w-full max-w-xl rounded-xl border border-border bg-card p-6 shadow-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-textSecondary">
            {mode === 'edit'
              ? 'Manage dealer records using the real backend contract and a valid dealer-owner account.'
              : 'Create both the dealer record and the owner login from one form.'}
          </p>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <Input name="name" defaultValue={values.name} placeholder="Dealer name" required />
          {mode === 'edit' ? (
            <FilterSelect
              label="Dealer owner"
              name="ownerId"
              defaultValue={values.ownerId}
              disabled={ownersLoading || owners.length === 0 || submitting}
              required
            >
              <option value="">
                {ownersLoading ? 'Loading owners...' : 'Select dealer owner'}
              </option>
              {owners.map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {owner.name} ({owner.email})
                </option>
              ))}
            </FilterSelect>
          ) : (
            <>
              <Input
                name="ownerName"
                defaultValue={values.ownerName}
                placeholder="Owner name"
                required
              />
              <Input
                name="ownerEmail"
                type="email"
                defaultValue={values.ownerEmail}
                placeholder="Owner email"
                autoCapitalize="none"
                autoCorrect="off"
                required
              />
              <Input
                name="ownerPassword"
                type="password"
                defaultValue={values.ownerPassword}
                placeholder="Owner password"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </>
          )}
          <p className="text-xs text-textSecondary">{helperText}</p>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                submitting || (mode === 'edit' ? ownersLoading || owners.length === 0 : false)
              }
            >
              {submitting ? (mode === 'edit' ? 'Saving...' : 'Creating...') : submitLabel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
