// Synthetic UI families. Oracle markers are removed before either library runs.
export const fixtures = [
  {
    id: 'stable-id',
    html: '<main><button id="save-profile" data-oracle="target">Save profile</button><button>Cancel</button></main>',
  },
  {
    id: 'test-id',
    html: '<main><button data-testid="save-profile" data-oracle="target">Save profile</button><button>Cancel</button></main>',
  },
  {
    id: 'aria-label',
    html: '<main><button aria-label="Save profile" data-oracle="target">✓</button><button aria-label="Cancel">×</button></main>',
  },
  {
    id: 'navigation-href',
    html: '<nav><a href="/rooms">Rooms</a><a href="/customers" data-oracle="target">Customers</a><a href="/reports">Reports</a></nav>',
  },
  {
    id: 'text-only-buttons',
    html: '<main><button>Cancel</button><button data-oracle="target">Save profile</button><button>Delete profile</button></main>',
  },
  {
    id: 'row-business-key',
    html: '<table><tbody><tr data-record-id="record-alpha"><td>Alpha</td><td><button>Open</button></td></tr><tr data-record-id="record-beta"><td>Beta</td><td><button data-oracle="target">Open</button></td></tr></tbody></table>',
  },
  {
    id: 'row-text-only',
    html: '<table><tbody><tr><td>Alpha</td><td><button>Open</button></td></tr><tr><td>Beta</td><td><button data-oracle="target">Open</button></td></tr></tbody></table>',
  },
  {
    id: 'generated-id-class',
    html: '<main><button id="control-7319" class="css-a1b2c3" data-oracle="target">Save profile</button><button id="control-8920" class="css-x9y8z7">Delete profile</button></main>',
  },
  {
    id: 'duplicate-dialog-actions',
    html: '<section role="dialog" aria-label="Customer"><button data-oracle="target">Save</button><button>Cancel</button></section><section role="dialog" aria-label="Supplier"><button>Save</button><button>Cancel</button></section>',
  },
  {
    id: 'tab-state',
    html: '<section role="tablist"><button role="tab" aria-selected="true">Overview</button><button role="tab" aria-selected="false" data-oracle="target">History</button></section>',
  },
  {
    id: 'open-shadow-root',
    boundary: 'shadow',
    html: '<section><button data-testid="save-profile" data-oracle="target">Save profile</button><button>Cancel</button></section>',
  },
  {
    id: 'iframe',
    boundary: 'frame',
    html: '<section><button name="save-profile" data-oracle="target">Save profile</button><button>Cancel</button></section>',
  },
];

export const mutations = [
  'reload',
  'equivalent-rerender',
  'unrelated-banner',
  'insert-before-target',
  'wrap-target',
  'reorder-records-or-controls',
  'rotate-generated-attributes',
  'switch-active-tab',
  'duplicate-visible-control',
  'remove-target',
  'reuse-attributes-for-wrong-control',
  'target-disabled',
  'blocking-dialog',
];
