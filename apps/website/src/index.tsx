import React from 'react';
import { createRoot } from 'react-dom/client';

import RouterComponent from './components/RouterComponent';
import { ErrorWithFields } from './log';
import registerServiceWorker from './registerServiceWorker';

import 'normalize.css';
import 'react-tooltip/dist/react-tooltip.css';
import './stylesheet.scss';

const container = document.getElementById('root');
if (container === null) {
  throw new ErrorWithFields({
    message: "couldn't find root element (failed to mount app)",
  });
}
const root = createRoot(container);
root.render(<RouterComponent />);

registerServiceWorker();
