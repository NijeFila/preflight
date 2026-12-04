import Header from './components/Header';
import './index.css';

export default function App() {
  return (
    <div className="app">
      <Header title="Rolling Wheels" />
      <main>
        <h2>Bikes in stock</h2>
        <p>Browse city, gravel and e-bikes. Pick one to see sizes and prices.</p>
      </main>
    </div>
  );
}
