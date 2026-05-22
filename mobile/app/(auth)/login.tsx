import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '@/store/auth-store';
import Colors from '@/constants/colors';

export default function LoginScreen() {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);

  const [mode, setMode] = useState<'account' | 'access-code'>('account');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const normalizedEmail = email.trim();
  const passwordHasEdgeWhitespace = password !== password.trim();

  const canSubmit = mode === 'account' ? normalizedEmail && password : code.length === 8;

  const handleLogin = async () => {
    if (!canSubmit || loading) return;
    setLoading(true);
    setError('');
    setInfoMessage('');

    try {
      if (mode === 'account') {
        await login({ email: normalizedEmail, password });
      } else {
        await login({ brokerCode: code });
      }
      // Store handles navigation via hydration check in layout
    } catch (err: any) {
      setError(err?.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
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
              <Text style={[styles.modeChipText, mode === 'account' && styles.modeChipTextActive]}>
                Dealer Login
              </Text>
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
              <Text
                style={[styles.modeChipText, mode === 'access-code' && styles.modeChipTextActive]}
              >
                Broker / Customer Code
              </Text>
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
                onSubmitEditing={() => {
                  void handleLogin();
                }}
              />
              <Text style={styles.helperText}>
                Use the same 8-digit code you use in the web app.
              </Text>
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
                  onSubmitEditing={() => {
                    void handleLogin();
                  }}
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
              {passwordHasEdgeWhitespace ? (
                <Text style={styles.warningText}>
                  Your password includes leading or trailing spaces.
                </Text>
              ) : null}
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
            onPress={() => {
              void handleLogin();
            }}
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
    borderRadius: 4,
    backgroundColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appName: {
    fontSize: 32,
    fontWeight: '700',
    color: Colors.gold,
    letterSpacing: -0.7,
  },
  tagline: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  formCard: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    gap: 18,
    shadowColor: Colors.slate,
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  formHeader: {
    gap: 4,
  },
  formTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.slate,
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
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 12,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeChipActive: {
    borderColor: Colors.gold,
    backgroundColor: Colors.highlightSoftLight,
  },
  modeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  modeChipTextActive: {
    color: Colors.gold,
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
    color: Colors.slateLight,
    marginTop: -4,
  },
  inlineLinkWrap: {
    alignSelf: 'flex-end',
  },
  inlineLink: {
    fontSize: 12,
    color: Colors.gold,
    fontWeight: '700',
  },
  input: {
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 18,
    color: Colors.slate,
    textAlign: 'center',
    letterSpacing: 6,
    fontWeight: '700',
  },
  accountInput: {
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: Colors.slate,
  },
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 4,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: Colors.slate,
  },
  eyeIcon: {
    paddingHorizontal: 12,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 4,
    backgroundColor: Colors.successLight,
    borderWidth: 1,
    borderColor: Colors.success,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: Colors.slate,
    fontWeight: '500',
    lineHeight: 18,
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 4,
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
    backgroundColor: Colors.gold,
    borderRadius: 4,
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
