// `inert` (mobile, while the navigation drawer covers the page) takes the
// content behind the drawer out of the tab order and the accessibility tree.
// React 18 passes it through only as a string.
export default function MainContent({ children, inert = false }) {
  return (
    <main
      id="main-content"
      className="main-content"
      tabIndex={-1}
      inert={inert ? '' : undefined}
    >
      {children}
    </main>
  );
}
