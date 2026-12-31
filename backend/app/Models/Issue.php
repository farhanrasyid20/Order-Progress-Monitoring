<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
class Issue extends Model {
    protected $guarded = [];
    public function history(): HasMany { return $this->hasMany(IssueHistory::class)->orderBy('occurred_at')->orderBy('id'); }
}
