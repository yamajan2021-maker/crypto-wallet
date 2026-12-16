import React, {useState} from 'react';

export default function Receive({coin, onBack}) {
  const [network, setNetwork] = useState('TRC20');
  const [copied, setCopied] = useState(false);

  const isUSDT = coin === 'USDT';

  const address = isUSDT
    ? network === 'TRC20'
      ? 'DEMO_TRC20_ADDRESS'
      : 'DEMO_ERC20_ADDRESS'
    : `DEMO_${coin}_ADDRESS`;

  const selectedStyle = {
    background: '#35c9a3',
    color: '#071b20',
    border: '2px solid #35c9a3',
    padding: '14px',
    borderRadius: '12px',
    fontWeight: 'bold',
    flex: 1
  };

  const normalStyle = {
    background: '#23334a',
    color: 'white',
    border: '2px solid #34435a',
    padding: '14px',
    borderRadius: '12px',
    fontWeight: 'bold',
    flex: 1
  };

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      alert('Copy is not available');
    }
  }

  return (
    <div className="panel">
      <button onClick={onBack}>← Back</button>

      <h2>Receive {coin}</h2>

      {isUSDT && (
        <>
          <p>Select Network</p>

          <div style={{display:'flex',gap:'12px',margin:'15px 0'}}>
            <button
              style={network === 'TRC20' ? selectedStyle : normalStyle}
              onClick={() => {
                setNetwork('TRC20');
                setCopied(false);
              }}>
              TRC20
            </button>

            <button
              style={network === 'ERC20' ? selectedStyle : normalStyle}
              onClick={() => {
                setNetwork('ERC20');
                setCopied(false);
              }}>
              ERC20
            </button>
          </div>

          <p>
            Selected Network:
            <strong style={{color:'#35c9a3'}}> {network}</strong>
          </p>
        </>
      )}

      <p>Your receiving address</p>

      <div style={{
        background:'#0b1020',
        padding:'15px',
        borderRadius:'12px',
        wordBreak:'break-all',
        border:'1px solid #34435a'
      }}>
        {address}
      </div>

      <button
        className="submit"
        onClick={copyAddress}>
        {copied ? 'Copied!' : 'Copy Address'}
      </button>

      <p className="notice">
        Demo only. This is not a real wallet address.
        Never send real funds.
      </p>
    </div>
  );
}
