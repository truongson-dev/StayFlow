import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button,
  Card,
  Checkbox,
  ChoicePicker,
  ChoiceTile,
  ContentActionCard,
  Disclosure,
  Input,
  InputField,
  InteractionRow,
  Label,
  NavigationTabs,
  SelectField,
  SelectionCard,
  Text,
  UIProvider,
  XStack,
  YStack,
  Bell,
} from '../src';
import { CardActionsMenu } from '../src/components/card-actions-menu.web';
import { SelectPopover } from '../src/components/select-popover.web';
import { StepperField } from '../src/components/stepper-field.web';

/** One of every @di/ui control that answers a press, enabled and disabled, for the cursor audit. */
function Fixture() {
  const [tab, setTab] = useState('a');
  const [view, setView] = useState('a');
  const [choice, setChoice] = useState('a');
  const [checked, setChecked] = useState(false);
  const [count, setCount] = useState(1);
  const [pressed, setPressed] = useState<string[]>([]);
  const press = (name: string) => () => setPressed((current) => [...current, name]);
  const noop = () => undefined;
  return (
    <YStack padding={16} gap={12} data-testid="cursor-fixture">
      <XStack gap={8}>
        <Button onPress={noop}>Primary</Button>
        <Button intent="secondary" onPress={noop}>
          Secondary
        </Button>
        <Button intent="outline" onPress={noop}>
          Outline
        </Button>
        <Button intent="ghost" onPress={noop}>
          Ghost
        </Button>
        <Button intent="link" onPress={noop}>
          Link
        </Button>
        <Button intent="danger" onPress={noop}>
          Danger
        </Button>
        <Button iconOnly aria-label="Notifications" onPress={noop}>
          <Bell size={16} />
        </Button>
      </XStack>
      <XStack gap={8}>
        <Button disabled onPress={noop}>
          Disabled primary
        </Button>
        <Button intent="outline" disabled onPress={noop}>
          Disabled outline
        </Button>
        <Button intent="link" disabled onPress={noop}>
          Disabled link
        </Button>
      </XStack>
      <InteractionRow aria-label="Row" onPress={noop}>
        <Text>Pressable row</Text>
      </InteractionRow>
      <InteractionRow aria-label="Disabled row" disabled onPress={noop}>
        <Text>Disabled row</Text>
      </InteractionRow>
      <ContentActionCard accessibilityLabel="Action card" onPress={noop}>
        <Text>Action card</Text>
      </ContentActionCard>
      <ContentActionCard accessibilityLabel="Disabled action card" disabled onPress={noop}>
        <Text>Disabled action card</Text>
      </ContentActionCard>
      <Card padding={12}>
        <Text>Card that does nothing</Text>
      </Card>
      <XStack gap={8} alignItems="center">
        <Checkbox id="cursor-check" checked={checked} onCheckedChange={(next) => setChecked(next === true)} />
        <Label htmlFor="cursor-check" cursor="pointer">
          Checkbox label
        </Label>
        <Checkbox id="cursor-check-off" disabled />
        <Label htmlFor="cursor-check-off" cursor="not-allowed">
          Disabled checkbox label
        </Label>
        <Label htmlFor="cursor-text">Text field label</Label>
        <Input id="cursor-text" aria-label="Labelled text input" />
      </XStack>
      <Input aria-label="Text input" defaultValue="text" />
      <Input aria-label="Disabled input" disabled defaultValue="disabled" />
      <InputField label="Field" defaultValue="field" />
      <NavigationTabs
        label="Tabs"
        value={tab}
        options={[
          { value: 'a', label: 'Tab A' },
          { value: 'b', label: 'Tab B' },
        ]}
        onValueChange={setTab}
      />
      <ChoicePicker
        label="Radios"
        value={view}
        options={[
          { value: 'a', label: 'Radio A' },
          { value: 'b', label: 'Radio B' },
        ]}
        onValueChange={setView}
      />
      <ChoicePicker
        label="Disabled radios"
        value={view}
        disabled
        options={[
          { value: 'a', label: 'Disabled radio A' },
          { value: 'b', label: 'Disabled radio B' },
        ]}
        onValueChange={setView}
      />
      <SelectionCard label="Selection card" selected={false} onSelect={noop} />
      <SelectionCard label="Disabled selection card" selected={false} disabled onSelect={noop} />
      <ChoiceTile icon={Bell} title="Choice tile" onPress={noop} />
      <ChoiceTile icon={Bell} title="Disabled choice tile" disabled onPress={noop} />
      <Disclosure title="Disclosure">
        <Text>Body</Text>
      </Disclosure>
      <SelectField
        accessibilityLabel="Native select"
        value={choice}
        onValueChange={setChoice}
        options={[
          { value: 'a', label: 'Option A' },
          { value: 'b', label: 'Option B' },
        ]}
      />
      <SelectField
        accessibilityLabel="Disabled select"
        disabled
        value={choice}
        onValueChange={setChoice}
        options={[{ value: 'a', label: 'Option A' }]}
      />
      <SelectPopover
        accessibilityLabel="Popover select"
        value={choice}
        onValueChange={setChoice}
        options={[
          { value: 'a', label: 'Option A' },
          { value: 'b', label: 'Option B' },
        ]}
      />
      <SelectPopover
        accessibilityLabel="Disabled popover select"
        disabled
        value={choice}
        onValueChange={setChoice}
        options={[{ value: 'a', label: 'Option A' }]}
      />
      <CardActionsMenu label="Menu" options={[{ label: 'Edit', onSelect: noop }]} />
      <StepperField label="Stepper" value={count} min={0} onChange={setCount} />
      <StepperField label="Disabled stepper" value={1} disabled onChange={noop} />
      <YStack data-testid="outer-row" cursor="pointer" onPress={press('outer')} padding={8}>
        <Button disabled onPress={press('disabled-inner')} data-testid="disabled-inner">
          Disabled inside a pressable row
        </Button>
      </YStack>
      <Text data-testid="pressed">{pressed.join(',')}</Text>
    </YStack>
  );
}

createRoot(document.getElementById('root')!).render(
  <UIProvider>
    <Fixture />
  </UIProvider>,
);
