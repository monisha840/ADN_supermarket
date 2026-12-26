// About, contact, FAQ and policy pages (same copy as the website's InfoPages).
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn, FadeInDown, LinearTransition } from 'react-native-reanimated';
import { ChevronDown, Clock, Leaf, Mail, MapPin, MessageSquare, Phone, ShieldCheck, Truck } from 'lucide-react-native';
import { Button, Card, EmptyState, PressableScale, Text } from '../../components/ui';
import { Header, Screen } from '../../components/ui/screen';
import { colors, radius, space } from '../../theme/tokens';
import { rupees } from '../../lib/format';
import type { Category } from '../../lib/types';
import { useAuth } from '../../context/auth';
import { realContact, useQuery } from '../../components/shop/data';

const FAQ = [
  {
    q: 'How fast do you deliver and what are the time slots?',
    a: 'We deliver daily between 7:00 AM and 8:30 PM across four convenient windows: Morning, Midday, Afternoon, and Evening. You pick your preferred slot during checkout.',
  },
  {
    q: 'How much is the delivery fee?',
    a: 'Standard local delivery is ₹40. Orders above ₹499 automatically unlock free delivery, and your basket tracks how close you are in real time.',
  },
  {
    q: 'Can I shop without creating an account?',
    a: 'Yes. You can browse all 10 categories, select pack weights, and add items to your basket as a guest. We only ask you to sign in when completing checkout so your order tracking and invoice stay securely tied to your account.',
  },
  {
    q: 'What payment methods are currently available?',
    a: 'Cash on Delivery (COD) is fully active for eligible orders. Online payments via Razorpay (UPI, cards, net banking) are available when the store has enabled them.',
  },
  {
    q: 'Can I cancel an order after placing it?',
    a: 'Yes. Orders can be cancelled from Orders → Order details before dispatch. Cancelled orders automatically restore item stock.',
  },
  {
    q: 'How do coupons work?',
    a: 'Active promo codes like FRESH10, WELCOME50, and SAVE100 can be copied from the home screen or picked directly inside your Cart and Checkout summary. Eligibility and caps are verified server-side.',
  },
];

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <View style={styles.faq}>
      {FAQ.map((item, i) => {
        const isOpen = open === i;
        return (
          <Animated.View key={item.q} layout={LinearTransition.springify().damping(20)} style={[styles.faqItem, i === FAQ.length - 1 && { borderBottomWidth: 0 }]}>
            <PressableScale scaleTo={0.99} hapticOnPress={false} onPress={() => setOpen(isOpen ? null : i)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} style={styles.faqHead}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>{item.q}</Text>
              <ChevronDown size={18} color={colors.textSecondary} style={{ transform: [{ rotate: isOpen ? '180deg' : '0deg' }] }} />
            </PressableScale>
            {isOpen ? (
              <Animated.View entering={FadeIn.duration(180)}>
                <Text variant="body" color={colors.textSecondary} style={{ paddingBottom: space.lg }}>{item.a}</Text>
              </Animated.View>
            ) : null}
          </Animated.View>
        );
      })}
    </View>
  );
}

function Policy({ sections }: { sections: [string, string][] }) {
  return (
    <View style={{ gap: space.xl }}>
      {sections.map(([h, b], i) => (
        <Animated.View key={h} entering={FadeInDown.delay(i * 50).springify().damping(18)} style={{ gap: space.sm }}>
          <Text variant="heading">{h}</Text>
          <Text variant="body" color={colors.textSecondary}>{b}</Text>
        </Animated.View>
      ))}
    </View>
  );
}

export default function InfoPage() {
  const { page } = useLocalSearchParams<{ page: string }>();
  const { config } = useAuth();
  const categories = useQuery<Category[]>(page === 'about' ? '/api/v1/categories' : null);
  const fee = rupees(config?.deliveryFeePaise ?? 4000);
  const free = rupees(config?.freeDeliveryThresholdPaise ?? 49900);

  let title = '';
  let subtitle: string | undefined;
  let body: React.ReactNode = null;

  switch (page) {
    case 'about':
      title = 'About YelloMart';
      subtitle = 'Your neighbourhood mini supermarket, rebuilt for speed.';
      body = (
        <View style={{ gap: space.lg }}>
          <Text variant="body" color={colors.textSecondary}>
            Fresh produce, authentic regional spices, pantry staples, dairy, snacks, and household essentials packed from our store shelves and delivered in your chosen time window.
          </Text>
          {[
            { icon: <Leaf size={20} color={colors.ink} />, t: 'Daily sourced', d: 'Vegetables, fruits, milk, and paneer are replenished every morning.' },
            { icon: <Truck size={20} color={colors.ink} />, t: 'Honest local delivery', d: `Free delivery above ${free} across local slots.` },
            { icon: <ShieldCheck size={20} color={colors.ink} />, t: 'Transparent pricing', d: 'No surprise charges — MRP, discounts, and live stock are shown upfront.' },
          ].map((x, i) => (
            <Animated.View key={x.t} entering={FadeInDown.delay(i * 60).springify().damping(18)}>
              <Card style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
                <View style={styles.icon}>{x.icon}</View>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{x.t}</Text>
                  <Text variant="caption" color={colors.textSecondary}>{x.d}</Text>
                </View>
              </Card>
            </Animated.View>
          ))}
          <Text variant="heading">Why shoppers choose YelloMart</Text>
          <Text variant="body" color={colors.textSecondary}>
            YelloMart combines the snappy browsing experience of quick-commerce with the reliability and care of a trusted neighbourhood supermarket. Every order is hand-inspected before packing so you receive firm produce, intact glass jars, and long-dated pantry staples.
          </Text>
          <Text variant="body" color={colors.textSecondary}>
            We stock {categories.data?.length || 10} dedicated departments covering masala & spices, vegetables, fruits, groceries, rice & grains, dairy, snacks & beverages, home essentials, personal care, and cleaning products.
          </Text>
          <Button title="Explore all departments" onPress={() => router.push('/categories')} />
        </View>
      );
      break;
    case 'contact': {
      title = 'Contact us';
      subtitle = 'We’re here to help with orders and store inquiries.';
      const phone = realContact(config?.supportPhone);
      const mail = realContact(config?.supportEmail);
      body = (
        <View style={{ gap: space.lg }}>
          <Card style={{ gap: space.lg }}>
            <Text variant="heading">{config?.storeName ?? 'YelloMart'} store desk</Text>
            <View style={styles.contactRow}>
              <MapPin size={18} color={colors.ink} />
              <Text variant="body" style={{ flex: 1 }}>Neighbourhood store & local delivery hub</Text>
            </View>
            {phone ? (
              <View style={styles.contactRow}>
                <Phone size={18} color={colors.ink} />
                <Text variant="body">{phone}</Text>
              </View>
            ) : null}
            {mail ? (
              <View style={styles.contactRow}>
                <Mail size={18} color={colors.ink} />
                <Text variant="body">{mail}</Text>
              </View>
            ) : null}
            <View style={styles.contactRow}>
              <Clock size={18} color={colors.ink} />
              <Text variant="body" style={{ flex: 1 }}>Open daily · 7:00 AM – 8:30 PM</Text>
            </View>
          </Card>
          <Card style={{ gap: space.md }}>
            <Text variant="heading">Send us a message</Text>
            <Text variant="caption" color={colors.textSecondary}>Share your order number, an item request or feedback — the store team replies in the app.</Text>
            <Button title="Write to support" variant="dark" icon={<MessageSquare size={18} color={colors.white} />} onPress={() => router.push('/support?topic=general')} />
          </Card>
        </View>
      );
      break;
    }
    case 'faq':
      title = 'FAQs';
      subtitle = 'Delivery windows, payments, coupons and cancellations.';
      body = (
        <View style={{ gap: space.lg }}>
          <Faq />
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>Still need help with an order?</Text>
            <Button title="Contact support" size="sm" variant="dark" onPress={() => router.push('/support')} />
          </Card>
        </View>
      );
      break;
    case 'shipping':
      title = 'Shipping & delivery';
      body = (
        <Policy
          sections={[
            ['1. Delivery coverage & windows', 'We deliver locally across our neighbourhood service zone seven days a week between 7:00 AM and 8:30 PM across four selectable delivery slots.'],
            ['2. Delivery fees', `Standard delivery is ${fee}. Orders meeting or exceeding ${free} qualify for free delivery automatically.`],
            ['3. Order inspection & cold chain', 'Fresh produce, milk, curd, and paneer are stored chilled and packed right before dispatch. Please check your bag upon handover and contact our desk promptly for any damaged or missing item.'],
          ]}
        />
      );
      break;
    case 'refunds':
      title = 'Returns & refunds';
      body = (
        <Policy
          sections={[
            ['1. Order cancellations', 'You can cancel an order directly from your order timeline while it is still in Placed or Confirmed status. Item stock is automatically restored.'],
            ['2. Damaged, spoiled, or wrong items', 'If fresh produce arrives bruised or a packaged item is damaged or incorrect, report it through Help & refunds within 24 hours of delivery for a replacement or refund.'],
            ['3. Sealed household items', 'Unopened home essentials, cleaning products, and pantry jars may be returned in original condition within 3 days of delivery.'],
          ]}
        />
      );
      break;
    case 'privacy':
      title = 'Privacy policy';
      body = (
        <Policy
          sections={[
            ['1. Information we collect', 'We collect only the details needed to fulfil your grocery orders: name, email address, phone number, delivery addresses, and order history. Passwords are stored strictly as cryptographic hashes.'],
            ['2. Guest basket storage', 'Guest basket items are kept on your device until you sign in, at which point they sync securely to your account cart.'],
            ['3. Data sharing', 'We never sell customer information. Account details are used solely for order fulfilment, invoice generation, and store support.'],
          ]}
        />
      );
      break;
    case 'terms':
      title = 'Terms & conditions';
      body = (
        <Policy
          sections={[
            ['1. Pricing & availability', 'All prices are displayed in INR and verified on the server during checkout. Stock is reserved atomically when an order is placed to prevent overselling.'],
            ['2. Coupons & promotions', 'Coupons are subject to minimum basket value, usage limits, and expiry dates configured by the store. One coupon applies per order.'],
            ['3. Cash on delivery & online payments', 'Cash on Delivery is available up to the configured store order limit. Online payments are processed securely by Razorpay when enabled by the store.'],
          ]}
        />
      );
      break;
    default:
      title = 'Not found';
      body = <EmptyState title="Page not found" message="This page doesn’t exist." action={<Button title="Go home" onPress={() => router.replace('/')} />} />;
  }

  return (
    <Screen header={<Header back title={title} subtitle={subtitle} large />} contentStyle={{ paddingTop: space.xs }}>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  faq: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
  },
  faqItem: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  faqHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.lg },
  icon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
