<?php
declare(strict_types=1);

namespace Ediary;

final class Router
{
    /** @var array<int, array{method:string, regex:string, handler:callable, auth:string}> */
    private array $routes = [];

    /**
     * @param string $auth 'public' | 'user' | 'admin'
     */
    public function add(string $method, string $pattern, callable $handler, string $auth = 'user'): self
    {
        $regex = preg_replace('#\{(\w+)\}#', '(?P<$1>[^/]+)', $pattern);
        $this->routes[] = [
            'method'  => $method,
            'regex'   => '#^' . $regex . '$#',
            'handler' => $handler,
            'auth'    => $auth,
        ];
        return $this;
    }

    public function get(string $p, callable $h, string $auth = 'user'): self    { return $this->add('GET', $p, $h, $auth); }
    public function post(string $p, callable $h, string $auth = 'user'): self   { return $this->add('POST', $p, $h, $auth); }
    public function put(string $p, callable $h, string $auth = 'user'): self    { return $this->add('PUT', $p, $h, $auth); }
    public function delete(string $p, callable $h, string $auth = 'user'): self { return $this->add('DELETE', $p, $h, $auth); }

    public function dispatch(Request $req): void
    {
        $pathMatched = false;
        foreach ($this->routes as $route) {
            if (!preg_match($route['regex'], $req->path, $m)) {
                continue;
            }
            $pathMatched = true;
            if ($route['method'] !== $req->method) {
                continue;
            }
            $req->params = array_filter($m, 'is_string', ARRAY_FILTER_USE_KEY);

            if ($route['auth'] !== 'public') {
                $req->user = Auth::userFromRequest($req);
                if ($route['auth'] === 'admin' && $req->user['role'] !== 'admin') {
                    throw HttpException::forbidden();
                }
            }
            ($route['handler'])($req);
            return;
        }
        throw $pathMatched
            ? new HttpException(405, 'method_not_allowed')
            : HttpException::notFound('route_not_found');
    }
}
