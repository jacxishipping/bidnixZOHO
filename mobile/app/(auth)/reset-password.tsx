import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { ApiError, post } from '@/lib/api';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';

const getPasswordResetErrorMessage = (error: unknown, mode: 'request' | 'reset') => {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return 'Unable to reach the backend. Check your network or API host settings and try again.';
    }

    if (error.status === 400 && mode === 'reset') {
      return 'This password reset link is invalid or has expired. Request a new link.';
    }

    if (error.status === 429) {
      return 'Too many password reset attempts. Wait a minute and try again.';
    }

    if (error.status >= 500) {
      return 'The password reset service is temporarily unavailable. Try again shortly.';
    }

    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return mode === 'reset'
    ? 'Unable to reset your password right now.'
    : 'Unable to send reset instructions right now.';
};

export default function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string; email?: string }>();
  const token = typeof params.token === 'string' ? params.token.trim() : '';
  const mode = token ? 'reset' : 'request';
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (typeof params.email === 'string') {
      setEmail(params.email);
    }
  }, [params.email]);

  const submitLabel = useMemo(() => {
    if (loading) {
      return mode === 'reset' ? 'Updating password...' : 'Sending instructions...';
    }

    return mode === 'reset' ? 'Update password' : 'Send reset instructions';
  }, [loading, mode]);

  const handleSubmit = async () => {
    setError('');
    setMessage('');

    if (mode === 'request') {
      const normalizedEmail = email.trim().toLowerCase();

      if (!normalizedEmail) {
        setError('Enter the email address on the account you want to recover.');
        return;
      }

      setLoading(true);

      try {
        const response = await post<{ message: string }, { email: string }>(
          '/auth/forgot-password',
          { email: normalizedEmail },
        );
        setEmail(normalizedEmail);
        setMessage(response.message);
      } catch (requestError) {
        setError(getPasswordResetErrorMessage(requestError, 'request'));
      } finally {
        setLoading(false);
      }

      return;
    }

    if (!token) {
      setError('This password reset link is invalid or has expired. Request a new link.');
      return;
    }

    if (newPassword.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setLoading(true);

    try {
      const response = await post<{ message: string }, { token: string; newPassword: string }>(
        '/auth/reset-password',
        {
          token,
          newPassword,
        },
      );

      router.replace({
        pathname: '/login',
        params: {
          email: email.trim() || undefined,
          message: response.message,
        },
      });
    } catch (resetError) {
      setError(getPasswordResetErrorMessage(resetError, 'reset'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.inner}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            activeOpacity={0.8}
          >
            <Ionicons name="chevron-back" size={18} color={Colors.highlightSoft} />
            <Text style={styles.backText}>Back to sign in</Text>
          </TouchableOpacity>
          <View style={styles.logoWrap}>
            <Ionicons
              name={mode === 'reset' ? 'key-outline' : 'mail-open-outline'}
              size={24}
              color={Colors.textInverse}
            />
          </View>
          <Text style={styles.title}>
            {mode === 'reset' ? 'Choose a new password' : 'Reset your password'}
          </Text>
          <Text style={styles.subtitle}>
            {mode === 'reset'
              ? 'Set a new password for your account. Existing sessions will be signed out.'
              : 'Enter your email address and we will send password reset instructions if the account exists.'}
          </Text>
        </View>

        <View style={styles.card}>
          {error ? (
            <View style={styles.errorCard}>
              <Ionicons name="alert-circle-outline" size={16} color={Colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {message ? (
            <View style={styles.infoCard}>
              <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} />
              <Text style={styles.infoText}>{message}</Text>
            </View>
          ) : null}

          {mode === 'request' ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="Dealer or customer email"
                placeholderTextColor={Colors.textMuted}
                keyboardType="email-address"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="send"
                onSubmitEditing={() => {
                  void handleSubmit();
                }}
              />
            </View>
          ) : (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>New password</Text>
              <TextInput
                style={styles.input}
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="At least 8 characters"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
              />

              <Text style={styles.label}>Confirm password</Text>
              <TextInput
                style={styles.input}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Confirm new password"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={() => {
                  void handleSubmit();
                }}
              />
            </View>
          )}

          <TouchableOpacity
            style={[styles.submitButton, loading && styles.submitButtonDisabled]}
            onPress={() => {
              void handleSubmit();
            }}
            disabled={loading}
            activeOpacity={0.84}
          >
            {loading ? (
              <ActivityIndicator color={Colors.textInverse} />
            ) : (
              <Text style={styles.submitText}>{submitLabel}</Text>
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
  backButton: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  backText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.highlightSoft,
  },
  logoWrap: {
    width: 54,
    height: 54,
    borderRadius: 4,
    backgroundColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Typography.h1,
    color: Colors.slate,
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadiusLg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xxl,
    gap: 16,
    ...Shadows.lg,
  },
  fieldGroup: {
    gap: 10,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.slate,
  },
  input: {
    backgroundColor: Colors.inputBg,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 16,
    paddingVertical: 16,
    fontSize: 16,
    color: Colors.slate,
  },
  submitButton: {
    backgroundColor: Colors.gold,
    borderRadius: Spacing.cardRadiusSm,
    minHeight: Spacing.btnH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitButtonDisabled: {
    opacity: 0.75,
  },
  submitText: {
    color: Colors.textInverse,
    fontSize: 15,
    fontWeight: '700',
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.danger,
    backgroundColor: Colors.dangerLight,
    borderRadius: Spacing.cardRadiusSm,
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
  errorText: {
    flex: 1,
    color: Colors.slate,
    fontSize: 13,
    lineHeight: 18,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.success,
    backgroundColor: Colors.successLight,
    borderRadius: Spacing.cardRadiusSm,
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
  infoText: {
    flex: 1,
    color: Colors.slate,
    fontSize: 13,
    lineHeight: 18,
  },
});
