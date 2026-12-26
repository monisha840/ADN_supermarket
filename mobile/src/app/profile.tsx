// Edit profile (PATCH /api/v1/account/profile): full name and mobile number.
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { router } from 'expo-router';
import { Mail } from 'lucide-react-native';
import { Button, Card, Input, Text, haptic } from '../components/ui';
import { Header, Screen, useToast } from '../components/ui/screen';
import { colors, space } from '../theme/tokens';
import { api, ApiError, errorMessage } from '../lib/api';
import { useAuth } from '../context/auth';

export default function ProfileScreen() {
  const toast = useToast();
  const { user, refreshUser, booting } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!booting && !user) router.replace('/login?next=/profile');
  }, [booting, user]);

  const dirty = fullName.trim() !== (user?.fullName ?? '') || phone.trim() !== (user?.phone ?? '');

  const save = async () => {
    const e: Record<string, string> = {};
    if (fullName.trim().length < 2) e.fullName = 'Name must be at least 2 characters';
    if (phone.trim() && !/^\+?[0-9\s-]{8,15}$/.test(phone.trim())) e.phone = 'Please enter a valid mobile number';
    setErrors(e);
    if (Object.keys(e).length) {
      haptic.error();
      return;
    }
    setSaving(true);
    try {
      await api('/api/v1/account/profile', { method: 'PATCH', body: { fullName: fullName.trim(), phone: phone.trim() } });
      await refreshUser();
      toast('Profile updated');
      router.back();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors(err.fieldErrors);
      toast(errorMessage(err, 'Unable to update profile.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        header={<Header back title="Profile" large />}
        footer={<Button title="Save changes" size="lg" full disabled={!dirty} loading={saving} onPress={save} />}
      >
        <View style={{ gap: space.lg }}>
          <Input label="Full name" value={fullName} onChangeText={setFullName} error={errors.fullName} autoComplete="name" textContentType="name" />
          <Input label="Mobile number" value={phone} onChangeText={setPhone} error={errors.phone} keyboardType="phone-pad" placeholder="+91 98765 43210" hint="Used for delivery updates on WhatsApp" />
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.muted, borderColor: 'transparent' }}>
            <Mail size={18} color={colors.textSecondary} />
            <View style={{ flex: 1 }}>
              <Text variant="captionStrong" color={colors.textSecondary}>Email</Text>
              <Text variant="body">{user?.email}</Text>
            </View>
          </Card>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
