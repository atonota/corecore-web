import { ConfigProvider, theme } from 'antd';
import { SampleDataNotice } from '@/mocks/SampleDataNotice';

/**
 * The sample data note uses the secondary text token. The description token gives 3.36 contrast in the light theme.
 * The shared `SampleDataNotice` file is outside this folder. So the fix is only in the preview.
 */
export function PreviewNotice() {
  const { token } = theme.useToken();
  return (
    <ConfigProvider theme={{ token: { colorTextDescription: token.colorTextSecondary } }}>
      <SampleDataNotice />
    </ConfigProvider>
  );
}
