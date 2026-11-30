/**
 * Seat probe fixture (browser half).
 *
 * Registers one entry in the shipped `sidebar.session.row.leading` list. The takeover
 * build renders that slot through the vendored `SessionNodeItem`, so finding this
 * marker inside a session row proves foreign row contributions still reach the row
 * instead of being swallowed by the group layer.
 *
 * Hand-written in the loader's closure-factory format on purpose: the fixture must
 * stay dependency-free and loadable without this repository's build step.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-seat-probe',
  factory: (require) => {
    const React = require('react')
    const marker = React.createElement('span', {
      'data-seat-probe': 'leading',
      title: 'seat probe',
      style: { fontSize: '10px', lineHeight: '16px', color: 'rgb(255, 105, 180)' },
    }, '●')
    function SeatProbe() {
      return marker
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.session.row.leading', function* () {
          yield ctx.slots.register({ name: 'sidebar.session.row.leading', id: 'seat-probe', order: 100 }, SeatProbe)
        })
      },
    }
  },
})
