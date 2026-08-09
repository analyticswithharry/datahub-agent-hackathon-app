declare module "@canvasjs/react-charts" {
  import * as React from "react";

  type CanvasJSChartProps = {
    options: Record<string, unknown>;
    containerProps?: Record<string, unknown>;
    onRef?: (ref: unknown) => void;
  };

  const CanvasJSReact: {
    CanvasJS: unknown;
    CanvasJSChart: React.ComponentType<CanvasJSChartProps>;
  };

  export default CanvasJSReact;
}
