// Browser-only component harness. No production auth, user sessions or network.
const path = require("path");
const webpack = require("webpack");
const root = path.resolve(__dirname, "..");
webpack({
  mode: "development",
  devtool: false,
  context: root,
  entry: "./tests/admin-view.jsx",
  output: { path: path.join(root, "node_modules/.cache/arena-browser"), filename: "admin.js" },
  resolve: { extensions: [".js", ".jsx"] },
  module: { rules: [{
    test: /\.jsx?$/, exclude: /node_modules/,
    use: { loader: "babel-loader", options: { presets: [[require.resolve("@babel/preset-react"), { runtime: "automatic" }]] } }
  }] },
  plugins: [new webpack.DefinePlugin({ "process.env": "{}" })]
}, (error, stats) => {
  if (error || stats.hasErrors()) {
    console.error(error || stats.toString({ errors: true, all: false }));
    process.exitCode = 1;
  }
});
