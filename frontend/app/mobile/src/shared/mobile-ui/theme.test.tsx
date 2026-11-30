import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createMobileUIConfig as developConfig, Text } from '@di/ui';
import { createMobileUIConfig, UIProvider, useApplicationColor } from './theme';

function Surface() {
  const background = useApplicationColor('mobileSettingsSurface');
  const card = useApplicationColor('surfaceWhiteThemed');
  return <div data-background={background} data-card={card} />;
}

describe('mobile appearance', () => {
  it('uses the develop mobile font configuration without creating a second default theme', () => {
    expect(createMobileUIConfig).toBe(developConfig);
    const config = createMobileUIConfig();
    expect(config.fonts.body.family).toBe('Roboto, Arial, sans-serif');
    const markup = renderToStaticMarkup(
      <UIProvider config={config}>
        <Text disableClassName>StayFlow</Text>
      </UIProvider>,
    );
    expect(markup.match(/--f-family:[^;}]+/g)).toContain('--f-family:Roboto, Arial, sans-serif');
  });

  it('keeps the light settings canvas and resolves dark canvas and cards from the develop palette', () => {
    const config = createMobileUIConfig();
    const light = renderToStaticMarkup(
      <UIProvider config={config} theme="light">
        <Surface />
      </UIProvider>,
    );
    const dark = renderToStaticMarkup(
      <UIProvider config={config} theme="dark">
        <Surface />
      </UIProvider>,
    );
    expect(light).toContain('data-background="#F9F8FE"');
    expect(dark).toContain(`data-background="${config.themes.dark.background.val}"`);
    expect(dark).toContain(`data-card="${config.themes.dark.surfaceWhiteThemed.val}"`);
    expect(dark).not.toContain('#F9F8FE');
  });
});
