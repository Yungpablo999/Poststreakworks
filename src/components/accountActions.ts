import React from 'react';

// Sign-out and account deletion, provided once by App.tsx so every profile sheet has them,
// including the ones screens open themselves (Home's avatar on iPhone). Props passed to
// UserProfileModal still win over these.
export interface AccountActions {
  onLogout?: () => void;
  /** Permanently deletes the account; resolves to an error message, or null when it worked */
  onDeleteAccount?: (typed: string) => Promise<string | null>;
  /** Opens the Plans page (test mode only, see PAYMENTS_TEST) */
  onOpenPlans?: () => void;
}

export const AccountActionsContext = React.createContext<AccountActions>({});
