import type { RuntimeRendererProps } from '../blockApi';
import type { TableProps } from '../../schema/types';
import { TableView } from './TableView';

export function TableRuntime({ block }: RuntimeRendererProps) {
  return <TableView props={block.props as TableProps} live />;
}
