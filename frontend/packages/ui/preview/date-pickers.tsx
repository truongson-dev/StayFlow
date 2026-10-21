import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, DatePicker, DateRangePicker, Text, UIProvider, YStack, type DateRange } from '../src';

// One picker per page, chosen by `?case=`, so the scenario's locators never meet a second calendar.
// A stay may start up to 20 Feb 2027 and end later; the dates are fixed, the scenario sets the clock to 29 Oct 2026.
const MIN = '2026-10-29';
const MAX_START = '2027-02-20';
const labels = { start: 'Nhận phòng', end: 'Trả phòng', reset: 'Chọn lại' };

const show = (range: DateRange | null) => (range ? `${range.start} → ${range.end}` : 'none');

function Birth() {
  const [birth, setBirth] = useState<string | null>('1990-12-17');
  return (
    <>
      <DatePicker label="Ngày sinh" value={birth} onValueChange={setBirth} />
      <Button onPress={() => setBirth('2051-06-10')}>Đặt ngày sinh 2051</Button>
      <Text data-testid="result">{birth ?? 'none'}</Text>
    </>
  );
}

function Stay() {
  const [stay, setStay] = useState<DateRange | null>(null);
  return (
    <>
      <DateRangePicker
        label="Kỳ lưu trú"
        value={stay}
        onValueChange={setStay}
        selectionLabels={labels}
        min={MIN}
        maxStart={MAX_START}
        allowSameDay={false}
      />
      <Text data-testid="result">{show(stay)}</Text>
    </>
  );
}

function Booking() {
  const [booking, setBooking] = useState<DateRange | null>(null);
  return (
    <>
      <YStack height={560}>
        <DateRangePicker
          label="Đặt phòng"
          value={booking}
          onValueChange={setBooking}
          selectionLabels={labels}
          guidedSelection={{
            compact: true,
            startPrompt: 'Chọn ngày nhận phòng',
            endPrompt: 'Chọn ngày trả phòng',
            completePrompt: 'Thời gian lưu trú',
          }}
          onClear={() => setBooking(null)}
          min={MIN}
          maxStart={MAX_START}
          allowSameDay={false}
        />
      </YStack>
      <Text data-testid="result">{show(booking)}</Text>
    </>
  );
}

const cases = { birth: Birth, stay: Stay, booking: Booking };

function Fixture() {
  const name = new URLSearchParams(location.search).get('case');
  const Picker = cases[name as keyof typeof cases] ?? Birth;
  return (
    <YStack padding={12} gap={12}>
      <Picker />
    </YStack>
  );
}

createRoot(document.getElementById('root')!).render(
  <UIProvider>
    <Fixture />
  </UIProvider>,
);
