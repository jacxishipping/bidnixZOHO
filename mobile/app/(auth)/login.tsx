import { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getDefaultMobileRouteForRole } from '@/lib/role-access';
import { ApiError } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import Colors from '@/constants/colors';

type LoginMode = 'account' | 'access-code';

const getLoginErrorMessage = (error: unknown, mode: LoginMode) => {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return 'Unable to reach the backend. Check your network or API host settings and try again.';
    }

    if (error.status === 401) {
      if (mode === 'access-code') {
        return 'Invalid access code. Check the 8-digit code and try again.';
      }

      if (error.message.includes('8-digit broker code')) {
        return 'This account signs in with an 8-digit access code, not a password.';
      }

      return 'Invalid email or password.';
    }

    if (error.status === 403 && error.message.includes('Verify your email')) {
      return 'Verify your email before signing in.';
    }

    if (error.status === 429) {
      return 'Too many sign-in attempts. Wait a minute and try again.';
    }

    if (error.status >= 500) {
      return 'The sign-in service is temporarily unavailable. Try again in a moment.';
    }

    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Unable to sign in right now. Please try again.';
};

export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; message?: string }>();
  const login = useAuthStore((s) => s.login);

  const [mode, setMode] = useState<LoginMode>('account');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  useEffect(() => {
    if (typeof params.email === 'string') {
      setEmail(params.email);
    }

    if (typeof params.message === 'string') {
      setInfoMessage(params.message);
    }
  }, [params.email, params.message]);

  const normalizedCode = code.replace(/\D/g, '').slice(0, 8);
  const normalizedEmail = email.trim();
  const passwordHasEdgeWhitespace = useMemo(() => password.length > 0 && password.trim() !== password, [password]);
  const canSubmit = mode === 'access-code'
    ? normalizedCode.length === 8
    : normalizedEmail.length > 0 && password.length > 0;

  const handleLogin = async () => {
    if (mode === 'access-code') {
      if (!/^\d{8}$/.test(normalizedCode)) {
        setError('Enter a valid 8-digit access code');
        return;
      }
    } else {
      if (!normalizedEmail) {
        setError('Enter your dealer email address');
        return;
      }

      if (!password) {
        setError('Enter your password');
        return;
      }
    }

    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const user = await login(
        mode === 'access-code'
          ? { brokerCode: normalizedCode }
          : { email: normalizedEmail, password },
      );

      if (mode === 'account' && normalizedEmail !== email) {
        setEmail(normalizedEmail);
      }

      router.replace(getDefaultMobileRouteForRole(user.role));
    } catch (err) {
      setError(getLoginErrorMessage(err, mode));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.logoWrap}>
            <Ionicons name="car-sport" size={26} color={Colors.textInverse} />
          </View>
          <Text style={styles.appName}>JXBidding</Text>
          <Text style={styles.tagline}>Sign in to continue</Text>
        </View>

        <View style={styles.formCard}>
          <View style={styles.formHeader}>
            <Text style={styles.formTitle}>Sign in</Text>
            <Text style={styles.formSubtitle}>
              {mode === 'account'
                ? 'Use your dealer email and password.'
                : 'Use your 8-digit broker or customer access code.'}
            </Text>
          </View>

          <View style={styles.modeSwitch}>
            <TouchableOpacity
              style={[styles.modeChip, mode === 'account' && styles.modeChipActive]}
              onPress={() => {
                setMode('account');
                setError('');
                setInfoMessage('');
              }}
              activeOpacity={0.82}
            >
              <Text style={[styles.modeChipText, mode === 'account' && styles.modeChipTextActive]}>Dealer Login</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeChip, mode === 'access-code' && styles.modeChipActive]}
              onPress={() => {
                setMode('access-code');
                setError('');
                setInfoMessage('');
              }}
              activeOpacity={0.82}
            >
              <Text style={[styles.modeChipText, mode === 'access-code' && styles.modeChipTextActive]}>Broker / Customer Code</Text>
            </TouchableOpacity>
          </View>

          {mode === 'access-code' ? (
            <View style={styles.field}>
              <TextInput
                style={styles.input}
                value={code}
                onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 8))}
                placeholder="Enter 8-digit code"
                placeholderTextColor={Colors.textMuted}
                keyboardType="number-pad"
                inputMode="numeric"
                maxLength={8}
                returnKeyType="done"
                onSubmitEditing={() => { void handleLogin(); }}
              />
              <Text style={styles.helperText}>Use the same 8-digit code you use in the web app.</Text>
            </View>
          ) : (
            <View style={styles.field}>
              <TextInput
                style={styles.accountInput}
                value={email}
                onChangeText={setEmail}
                placeholder="Dealer email"
                placeholderTextColor={Colors.textMuted}
                keyboardType="email-address"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                returnKeyType="next"
              />
              <Text style={styles.helperText}>Email is trimmed automatically before sign-in.</Text>
              <View style={styles.passwordContainer}>
                <TextInput
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Password"
                  placeholderTextColor={Colors.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="password"
                  returnKeyType="done"
                  onSubmitEditing={() => { void handleLogin(); }}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.eyeIcon}
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  accessibilityRole="button"
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={Colors.textSecondary}
                  />
                </TouchableOpacity>
              </View>
              {passwordHasEdgeWhitespace ? <Text style={styles.warningText}>Your password includes leading or trailing spaces.</Text> : null}
              <TouchableOpacity
                style={styles.inlineLinkWrap}
                activeOpacity={0.8}
                onPress={() => {
                  setError('');
                  setInfoMessage('');
                  router.push({
                    pathname: './reset-password',
                    params: normalizedEmail ? { email: normalizedEmail } : undefined,
                  });
                }}
              >
                <Text style={styles.inlineLink}>Forgot password?</Text>
              </TouchableOpacity>
            </View>
          )}

          {infoMessage ? (
            <View style={styles.infoCard}>
              <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} />
              <Text style={styles.infoText}>{infoMessage}</Text>
            </View>
          ) : null}

          {error ? (
            <View style={styles.errorCard}>
              <Ionicons name="alert-circle-outline" size={16} color={Colors.danger} />
              <Text style={styles.error}>{error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.btn, (loading || !canSubmit) && styles.btnDisabled]}
            onPress={() => { void handleLogin(); }}
            disabled={loading || !canSubmit}
            activeOpacity={0.82}
          >
            {loading ? (
              <ActivityIndicator color={Colors.background} />
            ) : (
              <Text style={styles.btnText}>Sign in</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  inner: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 36,
    gap: 18,
  },
  hero: {
    alignItems: 'center',
    gap: 12,
  },
  logoWrap: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appName: {
    fontSize: 32,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.7,
  },
  tagline: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  formCard: {
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    gap: 18,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  formHeader: {
    gap: 4,
  },
  formTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  formSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  modeSwitch: {
    flexDirection: 'row',
    gap: 8,
  },
  modeChip: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 12,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeChipActive: {
    borderColor: 'rgba(212,160,23,0.18)',
    backgroundColor: Colors.highlightSoftLight,
  },
  modeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  modeChipTextActive: {
    color: Colors.highlightSoft,
  },
  field: {
    gap: 12,
  },
  helperText: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: -2,
  },
  warningText: {
    fontSize: 12,
    color: Colors.goldDark,
    marginTop: -4,
  },
  inlineLinkWrap: {
    alignSelf: 'flex-end',
  },
  inlineLink: {
    fontSize: 12,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  input: {
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 18,
    color: Colors.textPrimary,
    textAlign: 'center',
    letterSpacing: 6,
    fontWeight: '700',
  },
  accountInput: {
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: Colors.textPrimary,
  },
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: Colors.textPrimary,
  },
  eyeIcon: {
    paddingHorizontal: 12,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 14,
    backgroundColor: Colors.successLight,
    borderWidth: 1,
    borderColor: Colors.success,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: Colors.textPrimary,
    fontWeight: '500',
    lineHeight: 18,
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: Colors.dangerLight,
    borderWidth: 1,
    borderColor: Colors.danger,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  error: {
    flex: 1,
    fontSize: 13,
    color: Colors.danger,
    fontWeight: '500',
  },
  btn: {
    backgroundColor: Colors.textPrimary,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  btnText: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textInverse,
  },
});

