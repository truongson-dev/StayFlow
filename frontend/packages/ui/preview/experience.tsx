import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Text, Tabs, UIProvider, YStack, Calendar, FormField } from '../src';
import { StatCard } from '../src/desktop.web';

function ExperienceFixture() {
  const [selected, setSelected] = useState('all');
  const [opened, setOpened] = useState(false);
  return (
    <YStack padding={24} gap={16}>
      <Button>Before tabs</Button>
      <Tabs
        label="Support status"
        value={selected}
        onChange={setSelected}
        items={[
          { value: 'all', label: 'All' },
          { value: 'open', label: 'Open' },
          { value: 'completed', label: 'Completed' },
        ]}
      />
      <Text role="status">Selected: {selected}</Text>
      <Button>After tabs</Button>
      <FormField label="Email" type="email" />
      <StatCard label="Arrivals" value={3} icon={<Calendar size={20} />} compact onPress={() => setOpened(true)} />
      <StatCard label="No access" value={4} icon={<Calendar size={20} />} compact />
      {opened && <Text role="status">Reservations opened</Text>}
    </YStack>
  );
}

createRoot(document.getElementById('root')!).render(
  <UIProvider>
    <ExperienceFixture />
  </UIProvider>,
);
