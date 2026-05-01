'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, X } from 'lucide-react';
import { usePost, useGet } from '@/hooks/useApi';

type CreateAccountModalProps = {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

export function CreateAccountModal({ open, onClose, onSuccess }: CreateAccountModalProps) {
  const [platform, setPlatform] = useState('copart');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [dealerId, setDealerId] = useState('');

  // Fetch dealers to assign this account to
  const { data: dealersRes } = useGet<any>(open ? '/dealers?limit=100' : null);
  const dealers = dealersRes?.data || [];

  const { execute, loading, error, reset } = usePost<any>('/auction-accounts');

  useEffect(() => {
    if (!open) {
      reset();
      return;
    }

    reset();
  }, [open, reset]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dealerId) {
      alert('Please select an owner dealership for this account.');
      return;
    }

    try {
      await execute({
        dealerId,
        platform,
        email,
        password,
        status: 'active',
      });
      onSuccess();
      onClose();
      // reset form
      setEmail('');
      setPassword('');
      setDealerId('');
      setPlatform('copart');
    } catch (err) {
      // Error handled by hook
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm" onClick={onClose}>
      <div 
        className="w-full max-w-md rounded-xl border border-border bg-card shadow-2xl relative" 
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-background/95 backdrop-blur z-10 p-5 border-b border-border flex justify-between items-center">
          <h2 className="text-xl font-bold tracking-tight">Add Auction Account</h2>
          <Button variant="ghost" size="icon" onClick={onClose} className="opacity-70 hover:opacity-100">
            <X size={20} />
          </Button>
        </div>

        <div className="p-6">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="p-3 rounded bg-danger/10 border border-danger/30 text-danger text-sm">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Owner Dealership</label>
              <select
                required
                value={dealerId}
                onChange={e => setDealerId(e.target.value)}
                className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
              >
                <option value="" disabled>-- Select Dealership --</option>
                {dealers.map((d: any) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <p className="text-xs text-textSecondary">Accounts must be bound to a dealership before they can be shared.</p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Platform</label>
              <div className="flex bg-background border border-border rounded p-1">
                <button
                  type="button"
                  className={`flex-1 text-sm py-1.5 rounded transition-colors ${platform === 'copart' ? 'bg-card text-gold shadow-sm font-semibold border border-border' : 'text-textSecondary hover:text-textPrimary'}`}
                  onClick={() => setPlatform('copart')}
                >
                  Copart
                </button>
                <button
                  type="button"
                  className={`flex-1 text-sm py-1.5 rounded transition-colors ${platform === 'iaai' ? 'bg-card text-gold shadow-sm font-semibold border border-border' : 'text-textSecondary hover:text-textPrimary'}`}
                  onClick={() => setPlatform('iaai')}
                >
                  IAAI
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Login Email</label>
              <input
                required
                type="email"
                placeholder="buyer@example.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Login Password</label>
              <input
                required
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
              />
            </div>

            <div className="pt-4">
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                {loading ? 'Adding Account...' : 'Add Account'}
              </Button>
            </div>

          </form>
        </div>
      </div>
    </div>
  );
}