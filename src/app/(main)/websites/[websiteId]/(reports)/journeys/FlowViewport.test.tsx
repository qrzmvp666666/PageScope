import { expect, test } from 'vitest';
import { render, screen } from '@/test/render';
import { FlowViewport } from './FlowViewport';

test('chart and metrics share a keyboard-accessible native scroll area without extra controls', () => {
  render(
    <FlowViewport width={1500}>
      <div>Chart</div>
      <table>
        <tbody>
          <tr>
            <td>Metrics</td>
          </tr>
        </tbody>
      </table>
    </FlowViewport>,
  );
  const region = screen.getByRole('region', { name: 'Scrollable Sankey chart and metrics' });
  expect(region).toContainElement(screen.getByText('Chart'));
  expect(region).toContainElement(screen.getByText('Metrics'));
  expect(region).toHaveAttribute('tabindex', '0');
  expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  expect(screen.queryByText('Scroll horizontally')).not.toBeInTheDocument();
});

test('preserves the legacy viewport when disabled', () => {
  render(
    <FlowViewport width={500} enabled={false}>
      Legacy chart
    </FlowViewport>,
  );
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  expect(screen.getByText('Legacy chart')).toBeInTheDocument();
});
