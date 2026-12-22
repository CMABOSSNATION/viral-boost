import { Link, type LinkProps } from 'react-router-dom';
import { useBase } from '../lib/base';

/** A link inside the music pages. In the music app its address gets the /m prefix. */
export function BLink({ to, ...rest }: LinkProps) {
  const base = useBase();
  return <Link to={typeof to === 'string' && to.startsWith('/') ? base + to : to} {...rest} />;
}
