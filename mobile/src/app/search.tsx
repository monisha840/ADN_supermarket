// Search with debounce, recent searches (kept on the device) and quick suggestions.
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { ArrowUpRight, ChevronLeft, Clock, PackageSearch, Search, TrendingUp, X } from 'lucide-react-native';
import { EmptyState, PressableScale, Text } from '../components/ui';
import { colors, fonts, radius, space } from '../theme/tokens';
import type { Category, ProductSummary } from '../lib/types';
import { QUICK_SEARCH_TERMS, useDebounced, useQuery } from '../components/shop/data';
import { ErrorState, RowSkeleton } from '../components/shop/kit';
import { ProductRow } from '../components/shop/ProductCard';
import { useGutter } from '../lib/layout';

const RECENT_KEY = 'ym_recent_searches_v1';

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  const [text, setText] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const term = useDebounced(text.trim(), 300);
  const results = useQuery<ProductSummary[]>(term.length >= 2 ? `/api/v1/products?q=${encodeURIComponent(term)}` : null);
  const categories = useQuery<Category[]>('/api/v1/categories');

  useEffect(() => {
    void AsyncStorage.getItem(RECENT_KEY)
      .then((raw) => {
        const parsed = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(parsed)) setRecent(parsed.filter((s): s is string => typeof s === 'string').slice(0, 8));
      })
      .catch(() => {});
  }, []);

  const remember = (value: string) => {
    const v = value.trim();
    if (v.length < 2) return;
    setRecent((prev) => {
      const next = [v, ...prev.filter((r) => r.toLowerCase() !== v.toLowerCase())].slice(0, 8);
      void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const clearRecent = () => {
    setRecent([]);
    void AsyncStorage.removeItem(RECENT_KEY).catch(() => {});
  };

  const runTerm = (v: string) => {
    setText(v);
    remember(v);
  };

  const submit = () => {
    const v = text.trim();
    if (v.length < 2) return;
    remember(v);
    Keyboard.dismiss();
  };

  const showSuggestions = term.length < 2;
  const matchedCats = term.length >= 2 ? (categories.data ?? []).filter((c) => c.name.toLowerCase().includes(term.toLowerCase())) : [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={[styles.top, { paddingTop: insets.top + space.sm }]}>
        <PressableScale onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back" style={styles.back}>
          <ChevronLeft size={22} color={colors.ink} />
        </PressableScale>
        <View style={styles.inputWrap}>
          <Search size={18} color={colors.textSecondary} />
          <TextInput
            ref={inputRef}
            autoFocus
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            returnKeyType="search"
            placeholder="Search groceries, brands, aisles"
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.ink}
            style={styles.input}
            accessibilityLabel="Search products"
            autoCorrect={false}
          />
          {text ? (
            <PressableScale
              onPress={() => {
                setText('');
                inputRef.current?.focus();
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={10}
              style={styles.clear}
            >
              <X size={14} color={colors.white} />
            </PressableScale>
          ) : null}
        </View>
      </View>

      {showSuggestions ? (
        <Animated.View entering={FadeIn.duration(160)} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingHorizontal: gutter, gap: space.xxl }}>
          {recent.length > 0 ? (
            <View>
              <View style={styles.blockHead}>
                <Text variant="heading">Recent searches</Text>
                <PressableScale onPress={clearRecent} accessibilityRole="button" accessibilityLabel="Clear recent searches" hitSlop={8}>
                  <Text variant="captionStrong" color={colors.textSecondary}>Clear</Text>
                </PressableScale>
              </View>
              {recent.map((r) => (
                <PressableScale key={r} onPress={() => runTerm(r)} scaleTo={0.99} style={styles.recentRow} accessibilityRole="button" accessibilityLabel={`Search ${r}`}>
                  <Clock size={16} color={colors.textTertiary} />
                  <Text variant="body" style={{ flex: 1 }}>{r}</Text>
                  <ArrowUpRight size={16} color={colors.textTertiary} />
                </PressableScale>
              ))}
            </View>
          ) : null}
          <View>
            <View style={styles.blockHead}>
              <Text variant="heading">Popular right now</Text>
            </View>
            <View style={styles.wrap}>
              {QUICK_SEARCH_TERMS.map((t) => (
                <PressableScale key={t} onPress={() => runTerm(t)} style={styles.pill} accessibilityRole="button" accessibilityLabel={`Search ${t}`}>
                  <TrendingUp size={14} color={colors.ink} />
                  <Text variant="captionStrong">{t}</Text>
                </PressableScale>
              ))}
            </View>
          </View>
          {(categories.data?.length ?? 0) > 0 ? (
            <View>
              <View style={styles.blockHead}>
                <Text variant="heading">Browse aisles</Text>
              </View>
              <View style={styles.wrap}>
                {categories.data!.map((c) => (
                  <PressableScale key={c.id} onPress={() => router.push(`/catalog?category=${c.slug}`)} style={styles.catPill} accessibilityRole="button" accessibilityLabel={c.name}>
                    <Text variant="caption">{c.name}</Text>
                  </PressableScale>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
        </Animated.View>
      ) : (
        <FlatList
          data={results.data ?? []}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ padding: space.lg, paddingHorizontal: gutter, gap: space.md, paddingBottom: insets.bottom + space.huge }}
          ListHeaderComponent={
            <View style={{ gap: space.md }}>
              {matchedCats.length > 0 ? (
                <View style={styles.wrap}>
                  {matchedCats.map((c) => (
                    <PressableScale key={c.id} onPress={() => router.push(`/catalog?category=${c.slug}`)} style={styles.pill} accessibilityRole="button" accessibilityLabel={`Open ${c.name}`}>
                      <Text variant="captionStrong">{c.name}</Text>
                      <ArrowUpRight size={14} color={colors.ink} />
                    </PressableScale>
                  ))}
                </View>
              ) : null}
              {results.data && results.data.length > 0 ? (
                <Text variant="caption" color={colors.textSecondary}>
                  {results.data.length} result{results.data.length === 1 ? '' : 's'} for “{term}”
                </Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            results.loading || term !== text.trim() ? (
              <RowSkeleton count={5} />
            ) : results.error ? (
              <ErrorState message={results.error} offline={results.offline} onRetry={results.refresh} />
            ) : (
              <EmptyState
                icon={<PackageSearch size={26} color={colors.ink} />}
                title={`No results for “${term}”`}
                message="Check the spelling or try a more general word like “rice” or “milk”."
              />
            )
          }
          renderItem={({ item, index }) => (
            <Animated.View entering={index < 8 ? FadeInDown.delay(index * 25).springify().damping(18) : undefined}>
              <ProductRow product={item} />
            </Animated.View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  back: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 46,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.ink,
  },
  input: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text, paddingVertical: 0 },
  clear: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.textTertiary, alignItems: 'center', justifyContent: 'center' },
  blockHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
  },
  catPill: {
    paddingHorizontal: 14,
    height: 36,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
