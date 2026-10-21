import { useState } from 'react';
import { createRoot } from 'react-dom/client';

import {
  ArrowRight,
  Button,
  Card,
  CardContent,
  Checkbox,
  DatePicker,
  DateRangePicker,
  DonutChart,
  Input,
  InputOTP,
  Label,
  PasswordInput,
  Separator,
  Spinner,
  TapeChart,
  Text,
  TrendChart,
  UIProvider,
  XStack,
  YStack,
  createUIConfig,
  type DateRange,
  type TapeChartRoom,
} from '../src';

const large = new URLSearchParams(window.location.search).has('large');
const config = createUIConfig(
  large
    ? {
        size: { field: 48, button: 52, otpHeight: 52, otpWidth: 42, icon: 20 },
        typography: { body: { size: 16, lineHeight: 24 }, button: { size: 18 } },
      }
    : {},
);

const tapeRooms: TapeChartRoom[] = [
  {
    id: 'r101',
    code: '101',
    typeLabel: 'Deluxe',
    segments: [
      {
        id: 'b1',
        label: 'Nguyễn An',
        detail: 'BK-0101',
        checkIn: '2026-09-22',
        checkOut: '2026-09-26',
        tone: 'active',
      },
      {
        id: 'b2',
        label: 'Trần Bình',
        detail: 'BK-0102',
        checkIn: '2026-09-26',
        checkOut: '2026-09-28',
        tone: 'upcoming',
      },
    ],
  },
  {
    id: 'r102',
    code: '102',
    typeLabel: 'Standard',
    segments: [
      {
        id: 'b3',
        label: 'Lê Chi',
        detail: 'BK-0103',
        checkIn: '2026-09-24',
        checkOut: '2026-09-25',
        tone: 'finished',
      },
      {
        id: 'b4',
        label: 'Phạm Dũng',
        detail: 'BK-0104',
        checkIn: '2026-09-27',
        checkOut: '2026-10-06',
        tone: 'tentative',
      },
    ],
  },
  {
    // Day use: two stays in and out on the 25th fold into one block beside the guest arriving that evening.
    id: 'r103',
    code: '103',
    typeLabel: 'Standard',
    segments: [
      {
        id: 'd1',
        label: 'Đỗ Giang',
        detail: 'BK-0106',
        checkIn: '2026-09-25',
        checkOut: '2026-09-25',
        tone: 'finished',
      },
      {
        id: 'd2',
        label: 'No guest name',
        unnamed: true,
        detail: 'BK-0107',
        checkIn: '2026-09-25',
        checkOut: '2026-09-25',
        tone: 'finished',
      },
      {
        id: 'b5',
        label: 'Hoàng Hà',
        note: 'Booker',
        detail: 'BK-0108',
        checkIn: '2026-09-25',
        checkOut: '2026-09-26',
        tone: 'upcoming',
      },
    ],
  },
  { id: 'r201', code: '201', typeLabel: 'Suite', segments: [] },
];

function Preview() {
  const [code, setCode] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [range, setRange] = useState<DateRange | null>(null);
  const [pressed, setPressed] = useState('');
  return (
    <UIProvider config={config}>
      <YStack backgroundColor="$background" minHeight="100vh" padding="$lg" gap="$lg">
        <Text variant="hero">Shared UI</Text>
        <YStack width={310} maxWidth="100%" gap="$md">
          <Text variant="subtitle">Form controls</Text>
          <Label htmlFor="email">Email</Label>
          <Input id="email" placeholder="reception@example.com" aria-label="Email" />
          <Label htmlFor="password">Password</Label>
          <PasswordInput
            id="password"
            aria-label="Password"
            defaultValue="sample-password"
            showPasswordLabel="Show password"
            hidePasswordLabel="Hide password"
          />
          <XStack alignItems="center" gap="$sm">
            <Checkbox id="remember" aria-label="Remember email" />
            <Label htmlFor="remember">Remember email</Label>
          </XStack>
          <InputOTP aria-label="Verification code" value={code} onChangeText={setCode} />
          <Button icon={ArrowRight} onPress={() => setSubmitted(true)}>
            Continue
          </Button>
          {submitted && <Text role="status">Submitted</Text>}
          <Separator />
          <Button intent="secondary">Secondary</Button>
          <Button intent="outline">Outline</Button>
          <Button intent="ghost">Ghost</Button>
          <Button intent="link">Contact manager</Button>
          <Button disabled>Disabled</Button>
          <Input disabled placeholder="Disabled input" />
          <Checkbox checked="indeterminate" aria-label="Mixed selection" />
          <Spinner color="$primary" />
          <Card>
            <CardContent>
              <Text variant="brand">Card</Text>
              <Text muted>Supporting text</Text>
            </CardContent>
          </Card>
        </YStack>
        <YStack width={360} maxWidth="100%" gap="$md">
          <Text variant="subtitle">Date pickers</Text>
          <DatePicker
            label="Check-in"
            placeholder="Choose a date"
            value={date}
            onValueChange={setDate}
            min="2026-09-01"
            max="2026-12-31"
            isDateDisabled={(day) => day.endsWith('-15')}
          />
          <DateRangePicker
            label="Stay"
            placeholder="Choose check-in and check-out"
            value={range}
            onValueChange={setRange}
            allowSameDay={false}
          />
          <Text muted>{range ? `${range.start} → ${range.end}` : (date ?? 'No date chosen')}</Text>
        </YStack>
        <YStack width={640} maxWidth="100%" gap="$md">
          <Text variant="subtitle">Charts</Text>
          <DonutChart
            total={24}
            totalLabel="rooms"
            slices={[
              { key: 'occupied', label: 'Occupied', value: 11, color: '$primary' },
              { key: 'ready', label: 'Ready', value: 8, color: '$desktopSuccessText' },
              { key: 'dirty', label: 'Needs cleaning', value: 5, color: '$desktopWarningText' },
            ]}
          />
          <TrendChart
            label="Room usage"
            series={[
              { key: 'occupied', label: 'Occupied', color: '$primary' },
              { key: 'vacant', label: 'Vacant', color: '$desktopChartSurface' },
            ]}
            points={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, index) => ({
              key: label,
              label,
              values: { occupied: 8 + ((index * 5) % 11), vacant: 24 - (8 + ((index * 5) % 11)) },
            }))}
            emptyMessage="No history"
          />
          <TrendChart label="Room usage" series={[]} points={[]} emptyMessage="Data appears after the first day." />
        </YStack>
        <YStack maxWidth="100%" gap="$md">
          <Text variant="subtitle">Tape chart</Text>
          <TapeChart
            label="Room occupancy"
            toneLabels={{
              tentative: 'On hold',
              upcoming: 'Confirmed',
              active: 'In house',
              finished: 'Checked out',
              blocked: 'Out of order',
            }}
            from="2026-09-21"
            days={14}
            today="2026-09-25"
            rooms={tapeRooms}
            unassigned={[
              {
                id: 'u1',
                label: 'Võ Em',
                detail: 'BK-0105',
                checkIn: '2026-09-25',
                checkOut: '2026-09-27',
                tone: 'upcoming',
              },
            ]}
            onSegmentPress={(segment, roomId) => setPressed(`${segment.id} in ${roomId ?? 'unassigned'}`)}
            onCellPress={(roomId, day) => setPressed(`${roomId} on ${day}`)}
          />
          {pressed ? <Text role="status">Pressed {pressed}</Text> : null}
        </YStack>
      </YStack>
    </UIProvider>
  );
}

createRoot(document.getElementById('root')!).render(<Preview />);
