// Which rows the signup permission step shows. A row appears only when tapping Continue can still change something:
// push when the OS will show its dialog (or already allows it), location only when the OS dialog will really appear,
// because Continue also records location consent and the user must get the OS choice to decline.
export type SignupPermissionState = {
  pushConfigured: boolean; pushGranted: boolean; pushUndetermined: boolean;
  native: boolean; locationGranted: boolean; locationCanAskAgain: boolean;
};
export function signupPermissionRows(state: SignupPermissionState) {
  return {
    push: state.pushConfigured && (state.pushGranted || state.pushUndetermined),
    location: state.native && !state.locationGranted && state.locationCanAskAgain,
  };
}
