import React from 'react';

// Sign-out and account deletion, provided once by App.tsx so every profile sheet has them,
// including the ones screens open themselves (Home's avatar on iPhone). Props passed to
// UserProfileModal still win over these.
export interface AccountActions {
  onLogout?: () => void;
  /** Opens the questions Jarvis learns the creator from (niches, topics, goal, voice) */
  onTeachJarvis?: () => void;
  /** Web, for whoever bought a plan on the website: change it, cancel it, or see bills */
  onOpenBilling?: () => void;
  /** Permanently deletes the account; resolves to an error message, or null when it worked */
  onDeleteAccount?: (typed: string) => Promise<string | null>;
  /** Opens the plans page (only in builds that have one, see PLANS_PAGE) */
  onOpenPlans?: () => void;
  /** Reads the plan from the server again */
  refreshPlan?: () => void;
}

export const AccountActionsContext = React.createContext<AccountActions>({});
