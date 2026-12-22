import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InstancesProvider, useInstances } from './InstancesContext';
import { fetchInstances } from '../services/instances';

vi.mock('./AuthContext', () => {
  const getAccessToken = () => Promise.resolve('token');
  return { useAuth: () => ({ getAccessToken }) };
});
vi.mock('../services/instances', () => ({
  fetchInstances: vi.fn(() => Promise.resolve({ instances: [], total: 0 })),
  setFavorite: vi.fn(),
}));

function List() {
  useInstances({ load: true });
  return null;
}

describe('InstancesProvider', () => {
  it('loads the instances again when the list is shown again (e.g. returning from an instance)', async () => {
    const { rerender } = render(<InstancesProvider><List /></InstancesProvider>);
    await waitFor(() => expect(fetchInstances).toHaveBeenCalledTimes(1));

    rerender(<InstancesProvider>{null}</InstancesProvider>);
    rerender(<InstancesProvider><List /></InstancesProvider>);

    await waitFor(() => expect(fetchInstances).toHaveBeenCalledTimes(2));
  });
});
