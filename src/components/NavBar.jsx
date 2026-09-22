export default function NavBar({ tab, setTab, onAdd, items, showAdd }) {
  return (
    <nav className="navbar">
      {showAdd && (
        <button className="nav-add" onClick={onAdd} title="เพิ่มสินค้า">
          +
        </button>
      )}
      {items.map((it) => (
        <button
          key={it.id}
          className={`nav-item ${tab === it.id ? 'active' : ''}`}
          onClick={() => setTab(it.id)}
        >
          <span className="nav-icon" aria-hidden>
            {it.icon}
          </span>
          <span>{it.label}</span>
          {it.badge > 0 && <span className="nav-badge">{it.badge > 99 ? '99+' : it.badge}</span>}
        </button>
      ))}
    </nav>
  )
}
